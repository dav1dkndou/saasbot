import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createCustomerSession, setCustomerSessionCookie } from '@/lib/storefront-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BotLookup = {
  id: string;
  name: string | null;
  status: string | null;
};

type VerifyOtpResultRow = {
  success?: boolean;
  error_message?: string;
  customer_data?: {
    id?: string | number;
    telegram_id?: number | string;
    username?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    balance?: number | string | null;
    total_orders?: number | null;
    total_spent?: number | string | null;
  } | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const BOT_CACHE_TTL_MS = 60_000;
const botCache = new Map<string, CacheEntry<BotLookup | null>>();
const botInFlight = new Map<string, Promise<BotLookup | null>>();

function normalizeSlug(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function parseTelegramId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseOtpCode(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  return value.trim();
}

function parseIpAddress(request: NextRequest): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  const realIp = request.headers.get('x-real-ip');

  if (forwardedFor) {
    return forwardedFor.split(',')[0].trim();
  }
  if (realIp) {
    return realIp.trim();
  }
  return 'unknown';
}

function getFromCacheNullable<T>(cache: Map<string, CacheEntry<T | null>>, key: string): { hit: boolean; value: T | null } {
  const entry = cache.get(key);
  if (!entry) {
    return { hit: false, value: null };
  }
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return { hit: false, value: null };
  }
  return { hit: true, value: entry.value };
}

function setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function getBotBySlug(botSlug: string): Promise<BotLookup | null> {
  const cacheKey = `bot:${botSlug}`;
  const cached = getFromCacheNullable(botCache, cacheKey);
  if (cached.hit) {
    return cached.value;
  }

  const inFlight = botInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<BotLookup | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('bots').select('id, name, status').eq('slug', botSlug).single();

    if (error || !data?.id) {
      setCache(botCache, cacheKey, null, BOT_CACHE_TTL_MS);
      return null;
    }

    const bot: BotLookup = {
      id: String(data.id),
      name: data.name,
      status: data.status
    };

    setCache(botCache, cacheKey, bot, BOT_CACHE_TTL_MS);
    return bot;
  })();

  botInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    botInFlight.delete(cacheKey);
  }
}

function toNumber(value: number | string | null | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function toInteger(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.trunc(value);
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const telegramIdNum = parseTelegramId(body.telegram_id);
    const botSlugRaw = typeof body.bot_slug === 'string' ? body.bot_slug : null;
    const botSlug = normalizeSlug(body.bot_slug);
    const otpCode = parseOtpCode(body.otp_code);

    if (telegramIdNum === null || !botSlugRaw || !botSlug || !otpCode) {
      return NextResponse.json({ success: false, error: 'Telegram ID, bot slug, and OTP code are required' }, { status: 400 });
    }

    if (!/^\d{6}$/.test(otpCode)) {
      return NextResponse.json({ success: false, error: 'Invalid OTP format' }, { status: 400 });
    }

    const bot = await getBotBySlug(botSlug);
    if (!bot) {
      return NextResponse.json({ success: false, error: 'Store not found' }, { status: 404 });
    }

    const supabase = createServiceRoleSupabase();
    const ip = parseIpAddress(request);
    const userAgent = request.headers.get('user-agent') || 'unknown';

    const { data: verificationResult, error: verifyError } = await supabase.rpc('verify_customer_otp', {
      p_telegram_id: telegramIdNum,
      p_bot_id: bot.id,
      p_otp_code: otpCode,
      p_ip_address: ip,
      p_user_agent: userAgent
    });

    if (verifyError) {
      logger.error('OTP verification error:', verifyError);
      return NextResponse.json({ success: false, error: 'Failed to verify OTP' }, { status: 500 });
    }

    const rawResult = Array.isArray(verificationResult) ? verificationResult[0] : verificationResult;
    const result = (rawResult ?? null) as VerifyOtpResultRow | null;

    if (!result || !result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result?.error_message || 'Invalid or expired OTP code'
        },
        { status: 401 }
      );
    }

    const customerData = result.customer_data;

    if (!customerData) {
      return NextResponse.json({ success: false, error: 'Customer data not found' }, { status: 404 });
    }

    if (!customerData.id || customerData.telegram_id === undefined || customerData.telegram_id === null || !customerData.first_name) {
      return NextResponse.json({ success: false, error: 'Customer data not found' }, { status: 404 });
    }

    const customerId = String(customerData.id);
    const customerTelegramId = parseTelegramId(customerData.telegram_id);
    if (customerTelegramId === null) {
      return NextResponse.json({ success: false, error: 'Customer data not found' }, { status: 404 });
    }

    const customerFirstName = String(customerData.first_name);
    const customerLastName = customerData.last_name ?? undefined;
    const customerUsername = customerData.username ?? undefined;
    const customerBalance = toNumber(customerData.balance);
    const customerTotalOrders = toInteger(customerData.total_orders);
    const customerTotalSpent = toNumber(customerData.total_spent);

    const sessionToken = await createCustomerSession(
      {
        id: customerId,
        telegram_id: customerTelegramId,
        username: customerUsername,
        first_name: customerFirstName,
        last_name: customerLastName,
        balance: customerBalance,
        total_orders: customerTotalOrders,
        total_spent: customerTotalSpent
      },
      bot.id
    );

    await setCustomerSessionCookie(sessionToken);

    logger.dev(`Customer ${customerTelegramId} logged in to store ${bot.name}`);

    return NextResponse.json({
      success: true,
      message: 'Login successful',
      customer: {
        id: customerId,
        telegram_id: customerTelegramId,
        username: customerUsername,
        first_name: customerFirstName,
        last_name: customerLastName,
        balance: customerData.balance,
        total_orders: customerTotalOrders
      },
      redirect_url: `/store/${botSlugRaw}/orders`
    });
  } catch (error) {
    logger.error('Verify OTP error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
