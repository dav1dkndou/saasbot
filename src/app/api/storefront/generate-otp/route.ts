import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { generateOTP } from '@/lib/encryption';
import { createTelegramBot } from '@/lib/telegram';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BotLookup = {
  id: string | number;
  telegram_token: string;
  name: string | null;
  username: string | null;
  status: string | null;
};

type CustomerLookup = {
  id: string | number;
  telegram_id: number;
  first_name: string | null;
  username: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const BOT_CACHE_TTL_MS = 60_000;
const CUSTOMER_CACHE_TTL_MS = 20_000;

const botCache = new Map<string, CacheEntry<BotLookup>>();
const customerCache = new Map<string, CacheEntry<CustomerLookup>>();
const botInFlight = new Map<string, Promise<BotLookup | null>>();
const customerInFlight = new Map<string, Promise<CustomerLookup | null>>();

function toTelegramId(rawValue: unknown): number | null {
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return Math.trunc(rawValue);
  }
  if (typeof rawValue === 'string') {
    const parsed = Number.parseInt(rawValue, 10);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function toBotSlug(rawValue: unknown): string | null {
  if (typeof rawValue !== 'string') {
    return null;
  }
  const normalized = rawValue.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function getFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function getBotBySlug(slug: string): Promise<BotLookup | null> {
  const cacheKey = `bot:${slug}`;
  const cached = getFromCache(botCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = botInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<BotLookup | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('bots').select('id, telegram_token, name, username, status').eq('slug', slug).single();
    if (error || !data) {
      return null;
    }

    const bot: BotLookup = {
      id: data.id,
      telegram_token: data.telegram_token,
      name: data.name,
      username: data.username,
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

async function getCustomerByTelegramAndBot(telegramId: number, botId: string | number): Promise<CustomerLookup | null> {
  const cacheKey = `customer:${botId}:${telegramId}`;
  const cached = getFromCache(customerCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = customerInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<CustomerLookup | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('customers')
      .select('id, telegram_id, first_name, username')
      .eq('telegram_id', telegramId)
      .eq('bot_id', botId)
      .single();

    if (error || !data) {
      return null;
    }

    const customer: CustomerLookup = {
      id: data.id,
      telegram_id: data.telegram_id,
      first_name: data.first_name,
      username: data.username
    };

    setCache(customerCache, cacheKey, customer, CUSTOMER_CACHE_TTL_MS);
    return customer;
  })();

  customerInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    customerInFlight.delete(cacheKey);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const telegramIdNum = toTelegramId(body.telegram_id);
    const botSlug = toBotSlug(body.bot_slug);

    if (telegramIdNum === null || !botSlug) {
      return NextResponse.json({ success: false, error: 'Telegram ID and bot slug are required' }, { status: 400 });
    }

    const bot = await getBotBySlug(botSlug);
    if (!bot) {
      return NextResponse.json({ success: false, error: 'Store not found' }, { status: 404 });
    }

    if (bot.status !== 'active') {
      return NextResponse.json({ success: false, error: 'Store is currently inactive' }, { status: 403 });
    }

    const customer = await getCustomerByTelegramAndBot(telegramIdNum, bot.id);
    if (!customer) {
      return NextResponse.json(
        {
          success: false,
          error: 'Customer not found',
          message: 'Please start the bot first by sending /start',
          bot_username: bot.username,
          bot_link: `https://t.me/${bot.username}?start=storefront`
        },
        { status: 404 }
      );
    }

    const otpCode = generateOTP(6);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const supabase = createServiceRoleSupabase();
    const { data: otpRecord, error: otpError } = await supabase
      .from('customer_otp_codes')
      .insert({
        customer_id: customer.id,
        telegram_id: telegramIdNum,
        bot_id: bot.id,
        otp_code: otpCode,
        expires_at: expiresAt.toISOString(),
        verified: false
      })
      .select()
      .single();

    if (otpError) {
      logger.error('Failed to save OTP:', otpError);
      return NextResponse.json({ success: false, error: 'Failed to generate OTP' }, { status: 500 });
    }

    try {
      const telegramBot = createTelegramBot({ token: bot.telegram_token });

      const message = ` Kode OTP Login\n\n` + `Kode OTP Anda: ${otpCode}\n\n` + `Kode ini berlaku selama 10 menit.\n` + `Jangan bagikan kode ini kepada siapapun!\n\n` + `Jika Anda tidak meminta kode ini, abaikan pesan ini.`;

      await telegramBot.sendMessage(telegramIdNum, message);

      logger.dev(`OTP sent to Telegram ID ${telegramIdNum} for bot ${bot.name}`);
    } catch (telegramError) {
      logger.error('Failed to send OTP via Telegram:', telegramError);

      await supabase.from('customer_otp_codes').delete().eq('id', otpRecord.id);

      return NextResponse.json(
        {
          success: false,
          error: 'Failed to send OTP',
          message: 'Could not send OTP to your Telegram. Please make sure you have started the bot.'
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'OTP sent to your Telegram',
      expires_in: 600,
      customer_name: customer.first_name
    });
  } catch (error) {
    logger.error('Generate OTP error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
