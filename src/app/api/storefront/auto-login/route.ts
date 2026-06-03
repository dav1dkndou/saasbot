import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createCustomerSession } from '@/lib/storefront-auth';
import { validateAutoLoginToken } from '@/lib/auto-login-tokens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type BotRow = {
  id: string | number;
  name: string | null;
  status: string | null;
  slug: string | null;
};

type CustomerRow = {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  balance: number | string | null;
  total_orders: number | null;
  total_spent: number | string | null;
};

const LOOKUP_CACHE_TTL_MS = 15_000;
const lookupCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

const getCached = <T,>(key: string): T | null => {
  const entry = lookupCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      lookupCache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCached = <T,>(key: string, data: T): void => {
  lookupCache.set(key, {
    data,
    expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS,
  });
};

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlight.get(key);
  if (current) {
    return current as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending as Promise<unknown>);
  return pending;
};

const toNumber = (value: number | string | null | undefined): number => {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getBaseUrl = (request: NextRequest): string => {
  return process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
};

const getBotCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  botId: string,
  botSlug: string,
): Promise<BotRow | null> => {
  const normalizedSlug = botSlug.toLowerCase();
  const key = `bot:${botId}:${normalizedSlug}`;
  const cached = getCached<BotRow | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached<BotRow | null>(key);
    if (existing) {
      return existing;
    }

    const { data, error } = await supabase
      .from('bots')
      .select('id, name, status, slug')
      .eq('id', botId)
      .eq('slug', normalizedSlug)
      .single();

    const bot = !error && data ? (data as BotRow) : null;
    setCached(key, bot);
    return bot;
  });
};

const getCustomerCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  botId: string,
  telegramId: number,
): Promise<CustomerRow | null> => {
  const key = `customer:${botId}:${telegramId}`;
  const cached = getCached<CustomerRow | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached<CustomerRow | null>(key);
    if (existing) {
      return existing;
    }

    const { data, error } = await supabase
      .from('customers')
      .select('id, telegram_id, username, first_name, last_name, balance, total_orders, total_spent')
      .eq('telegram_id', telegramId)
      .eq('bot_id', botId)
      .single();

    const customer = !error && data ? (data as CustomerRow) : null;
    setCached(key, customer);
    return customer;
  });
};

export async function GET(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get('token');
    const baseUrl = getBaseUrl(request);

    if (!token) {
      return NextResponse.redirect(new URL('/login?error=missing_token', baseUrl));
    }

    const tokenResult = await validateAutoLoginToken(token);

    if (!tokenResult.success || !tokenResult.telegram_id || !tokenResult.bot_id || !tokenResult.bot_slug) {
      logger.error('Token validation failed:', tokenResult.error_message);
      return NextResponse.redirect(new URL(`/store/${tokenResult.bot_slug || 'unknown'}/login?error=invalid_token`, baseUrl));
    }

    const { telegram_id: telegramId, bot_id: tokenBotId, bot_slug: botSlug } = tokenResult;
    const supabase = createServiceRoleSupabase();

    const bot = await getBotCached(supabase, tokenBotId, botSlug);
    if (!bot) {
      return NextResponse.redirect(new URL(`/store/${botSlug}/login?error=store_not_found`, baseUrl));
    }

    if (bot.status !== 'active') {
      return NextResponse.redirect(new URL(`/store/${botSlug}/login?error=store_inactive`, baseUrl));
    }

    const botId = String(bot.id);
    const customer = await getCustomerCached(supabase, botId, telegramId);
    if (!customer) {
      return NextResponse.redirect(new URL(`/store/${botSlug}/login?error=customer_not_found`, baseUrl));
    }

    const sessionToken = await createCustomerSession(
      {
        id: customer.id,
        telegram_id: customer.telegram_id,
        username: customer.username || undefined,
        first_name: customer.first_name || 'Customer',
        last_name: customer.last_name || undefined,
        balance: toNumber(customer.balance),
        total_orders: customer.total_orders || 0,
        total_spent: toNumber(customer.total_spent),
      },
      botId,
    );

    const response = NextResponse.redirect(new URL(`/store/${botSlug}/orders`, baseUrl));

    response.cookies.set('customer_session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
    });

    return response;
  } catch (error) {
    logger.error('Auto-login error:', error);
    return NextResponse.redirect(new URL('/login?error=internal_error', getBaseUrl(request)));
  }
}
