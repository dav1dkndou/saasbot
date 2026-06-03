import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { withErrorHandler, errorResponse, parseBody, validateRequired, AuthenticationError, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type BotInfo = {
  telegram_token: string | null;
  name: string | null;
};

type UserStore = {
  id: string;
  bot_id: string | null;
  bots: BotInfo | BotInfo[] | null;
};

const STORES_CACHE_TTL_MS = 20_000;
const OWNERSHIP_CACHE_TTL_MS = 20_000;

const storesCache = new Map<string, CacheEntry<UserStore[]>>();
const ownershipCache = new Map<string, CacheEntry<boolean>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const getCached = <T>(cache: Map<string, CacheEntry<T>>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = <T>(cache: Map<string, CacheEntry<T>>, key: string, data: T, ttlMs: number) => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
};

const withInFlight = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, pending as Promise<unknown>);
  return pending;
};

const resolveBot = (stores: UserStore[]): { token: string | null; name: string | null } => {
  for (const store of stores) {
    const bot = Array.isArray(store.bots) ? store.bots[0] : store.bots;
    if (bot?.telegram_token) {
      return {
        token: bot.telegram_token,
        name: bot.name || 'Bot'
      };
    }
  }

  return {
    token: null,
    name: null
  };
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const supabaseAdmin = createServiceRoleSupabase();

  const authHeader = request.headers.get('authorization');
  if (!authHeader) {
    throw new AuthenticationError('Missing authorization header');
  }

  const {
    data: { user },
    error: authError
  } = await supabaseAdmin.auth.getUser(authHeader.replace('Bearer ', ''));

  if (authError || !user) {
    throw new AuthenticationError('Unauthorized');
  }

  const body = await parseBody<{
    telegram_user_id: string;
    message: string;
    message_type?: string;
  }>(request);
  validateRequired(body, ['telegram_user_id', 'message']);

  const message_type = body.message_type || 'text';

  const userStores = await withInFlight(`stores:${user.id}`, async () => {
    const cachedStores = getCached(storesCache, user.id);
    if (cachedStores) {
      return cachedStores;
    }

    const { data, error } = await supabaseAdmin
      .from('stores')
      .select(
        `
          id,
          bot_id,
          bots!inner (
            id,
            telegram_token,
            name
          )
        `
      )
      .eq('user_id', user.id);

    if (error) {
      throw new Error('Failed to fetch stores');
    }

    const stores = (data || []) as UserStore[];
    setCached(storesCache, user.id, stores, STORES_CACHE_TTL_MS);
    return stores;
  });

  if (!userStores || userStores.length === 0) {
    throw new NotFoundError('Stores for user');
  }

  const { token: botToken, name: botName } = resolveBot(userStores);

  if (!botToken) {
    throw new NotFoundError('Active bot. Please setup a Telegram bot first.');
  }

  const storeIds = userStores.map(store => store.id);
  const ownershipCacheKey = `${user.id}:${body.telegram_user_id}:${storeIds.sort().join(',')}`;

  const isOwned = await withInFlight(`customer_ownership:${ownershipCacheKey}`, async () => {
    const cachedOwnership = getCached(ownershipCache, ownershipCacheKey);
    if (cachedOwnership !== null) {
      return cachedOwnership;
    }

    const { data: customerOrders, error: customerError } = await supabaseAdmin.from('orders').select('customer_id').eq('telegram_user_id', body.telegram_user_id).in('store_id', storeIds).limit(1);

    if (customerError) {
      throw new Error(customerError.message);
    }

    const owned = !!customerOrders && customerOrders.length > 0;
    setCached(ownershipCache, ownershipCacheKey, owned, OWNERSHIP_CACHE_TTL_MS);
    return owned;
  });

  if (!isOwned) {
    throw new NotFoundError('Customer or does not belong to your stores');
  }

  const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;

  const telegramResponse = await fetch(telegramUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      chat_id: body.telegram_user_id,
      text: body.message,
      parse_mode: 'HTML'
    })
  });

  const telegramResult = await telegramResponse.json();

  if (!telegramResponse.ok) {
    let errorMessage = 'Failed to send message';
    if (telegramResult.description) {
      if (telegramResult.description.includes('blocked')) {
        errorMessage = 'Customer has blocked the bot';
      } else if (telegramResult.description.includes('user not found')) {
        errorMessage = 'Customer not found on Telegram';
      } else if (telegramResult.description.includes('chat not found')) {
        errorMessage = 'Chat not found. Customer may have deleted the conversation.';
      } else {
        errorMessage = telegramResult.description;
      }
    }

    return errorResponse(errorMessage, 400);
  }

  try {
    await supabaseAdmin.from('activity_logs').insert({
      user_id: user.id,
      action: 'MESSAGE_SENT',
      resource_type: 'CUSTOMER',
      resource_id: body.telegram_user_id,
      description: `Sent ${message_type} message to customer`,
      metadata: {
        telegram_user_id: body.telegram_user_id,
        message_type,
        message_preview: body.message.substring(0, 100) + (body.message.length > 100 ? '...' : ''),
        bot_name: botName,
        telegram_response: {
          message_id: telegramResult.result?.message_id,
          date: telegramResult.result?.date
        }
      }
    });
  } catch (_error) {
  }

  return NextResponse.json({
    success: true,
    message: 'Message sent successfully',
    telegram_response: telegramResult.result
  });
});
