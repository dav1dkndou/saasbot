import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { withErrorHandler, errorResponse, parseBody, parseQueryParams, validateRequired, NotFoundError, ValidationError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const BALANCE_CACHE_TTL_MS = 20_000;
const TRANSACTION_CACHE_TTL_MS = 20_000;
const CUSTOMER_GET_CACHE_TTL_MS = 20_000;

const balanceCache = new Map<string, CacheEntry<unknown>>();
const transactionsCache = new Map<string, CacheEntry<unknown>>();
const customerGetCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const getCacheValue = <T>(cache: Map<string, CacheEntry<unknown>>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCacheValue = <T>(cache: Map<string, CacheEntry<unknown>>, key: string, data: T, ttlMs: number) => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
};

const clearCustomerCaches = (telegramUserId: string) => {
  balanceCache.delete(telegramUserId);

  for (const key of transactionsCache.keys()) {
    if (key.startsWith(`${telegramUserId}:`)) {
      transactionsCache.delete(key);
    }
  }

  for (const key of customerGetCache.keys()) {
    if (key.startsWith(`${telegramUserId}:`)) {
      customerGetCache.delete(key);
    }
  }

  for (const key of inFlightRequests.keys()) {
    if (key.includes(`:${telegramUserId}`)) {
      inFlightRequests.delete(key);
    }
  }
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

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{
    action: string;
    telegram_user_id: string;
    amount?: number;
    description?: string;
    limit?: number;
    offset?: number;
  }>(request);
  validateRequired(body, ['action', 'telegram_user_id']);

  const supabase = createServiceRoleSupabase();

  switch (body.action) {
    case 'check_balance': {
      const cached = getCacheValue<Record<string, unknown>>(balanceCache, body.telegram_user_id);
      if (cached) {
        return NextResponse.json({
          success: true,
          ...cached
        });
      }

      const data = await withInFlight(`check_balance:${body.telegram_user_id}`, async () => {
        const { data: rpcData, error } = await supabase.rpc('check_customer_balance', {
          p_telegram_user_id: body.telegram_user_id
        });

        if (error) throw new Error(error.message);
        if (!rpcData || rpcData.length === 0) throw new NotFoundError('Customer');
        return rpcData[0] as Record<string, unknown>;
      });

      setCacheValue(balanceCache, body.telegram_user_id, data, BALANCE_CACHE_TTL_MS);

      return NextResponse.json({
        success: true,
        ...data
      });
    }

    case 'top_up': {
      if (!body.amount || body.amount <= 0) {
        throw new ValidationError('Valid amount required for top up');
      }

      const { data, error } = await supabase.rpc('top_up_customer_balance', {
        p_telegram_user_id: body.telegram_user_id,
        p_amount: body.amount,
        p_description: body.description || 'Admin top up'
      });

      if (error) throw new Error(error.message);
      if (!data || data.length === 0) throw new Error('Failed to top up balance');

      const result = data[0];
      if (!result.success) {
        return errorResponse(result.error_message, 400);
      }

      clearCustomerCaches(body.telegram_user_id);

      return NextResponse.json({
        success: true,
        message: 'Balance topped up successfully',
        new_balance: result.new_balance,
        transaction_id: result.transaction_id
      });
    }

    case 'deduct': {
      if (!body.amount || body.amount <= 0) {
        throw new ValidationError('Valid amount required for deduction');
      }

      const { data, error } = await supabase.rpc('update_customer_balance', {
        p_telegram_user_id: body.telegram_user_id,
        p_amount: body.amount,
        p_type: 'debit',
        p_description: body.description || 'Admin adjustment',
        p_reference_type: 'admin_adjustment'
      });

      if (error) throw new Error(error.message);
      if (!data || data.length === 0) throw new Error('Failed to deduct balance');

      const result = data[0];
      if (!result.success) {
        return errorResponse(result.error_message, 400);
      }

      clearCustomerCaches(body.telegram_user_id);

      return NextResponse.json({
        success: true,
        message: 'Balance deducted successfully',
        new_balance: result.new_balance,
        transaction_id: result.transaction_id
      });
    }

    case 'get_transactions': {
      const limit = body.limit || 10;
      const offset = body.offset || 0;
      const cacheKey = `${body.telegram_user_id}:${limit}:${offset}`;

      const cached = getCacheValue<{ data: unknown[]; count: number }>(transactionsCache, cacheKey);
      if (cached) {
        return NextResponse.json({
          success: true,
          data: cached.data,
          count: cached.count
        });
      }

      const payload = await withInFlight(`get_transactions:${cacheKey}`, async () => {
        const { data, error } = await supabase
          .from('customer_balance_transactions')
          .select('*')
          .eq('telegram_user_id', body.telegram_user_id)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit - 1);

        if (error) throw new Error(error.message);

        return {
          data: data || [],
          count: data?.length || 0
        };
      });

      setCacheValue(transactionsCache, cacheKey, payload, TRANSACTION_CACHE_TTL_MS);

      return NextResponse.json({
        success: true,
        data: payload.data,
        count: payload.count
      });
    }

    default:
      throw new ValidationError('Invalid action');
  }
});

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url);
  validateRequired(params, ['telegram_user_id', 'bot_id']);

  const supabase = createServiceRoleSupabase();

  const telegramIdInt = parseInt(params.telegram_user_id);
  if (isNaN(telegramIdInt)) {
    throw new ValidationError('Invalid telegram_user_id format');
  }

  const cacheKey = `${params.telegram_user_id}:${params.bot_id}`;
  const cached = getCacheValue<{ customer_id: unknown; balance: number; total_spent: number; total_orders: number }>(customerGetCache, cacheKey);
  if (cached) {
    return NextResponse.json({
      success: true,
      data: cached
    });
  }

  const payload = await withInFlight(`get_customer:${cacheKey}`, async () => {
    const { data: customerCheck, error: customerError } = await supabase.from('customers').select('id, telegram_id, bot_id, first_name, balance, total_spent, total_orders').eq('telegram_id', telegramIdInt).eq('bot_id', params.bot_id).single();

    if (customerError) {
      throw new NotFoundError(`Customer with telegram_id: ${telegramIdInt} and bot_id: ${params.bot_id}`);
    }

    return {
      customer_id: customerCheck.id,
      balance: customerCheck.balance || 0,
      total_spent: customerCheck.total_spent || 0,
      total_orders: customerCheck.total_orders || 0
    };
  });

  setCacheValue(customerGetCache, cacheKey, payload, CUSTOMER_GET_CACHE_TTL_MS);

  return NextResponse.json({
    success: true,
    data: payload
  });
});
