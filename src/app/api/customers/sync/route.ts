import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { withErrorHandler, AuthenticationError, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type SyncOrder = {
  customer_id: string | null;
  telegram_user_id: string | number | null;
  customer_name: string | null;
  customer_telegram: string | null;
  created_at: string;
};

type SyncCustomerData = {
  telegram_id: string;
  telegram_user_id: string;
  first_name: string;
  last_name: string | null;
  full_name: string;
  username: string | null;
  language_code: string;
  status: string;
  last_interaction: string;
  created_at: string;
  updated_at: string;
};

type SyncResult = {
  telegram_id: string;
  action: 'updated' | 'skipped' | 'created';
  name: string;
  reason?: string;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const SYNC_EXECUTION_CACHE_TTL_MS = 15_000;
const syncExecutionCache = new Map<string, CacheEntry<unknown>>();
const syncInFlight = new Map<string, Promise<unknown>>();

const getCachedExecution = <T>(key: string): T | null => {
  const entry = syncExecutionCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      syncExecutionCache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCachedExecution = <T>(key: string, data: T, ttlMs: number) => {
  syncExecutionCache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
};

const withSyncInFlight = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
  const existing = syncInFlight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const pending = loader().finally(() => {
    syncInFlight.delete(key);
  });
  syncInFlight.set(key, pending as Promise<unknown>);
  return pending;
};

const getStoreIds = (stores: Array<{ id: string }>): string[] => stores.map(store => store.id);

const buildCustomerMap = (orders: SyncOrder[]) => {
  const customerMap = new Map<string, SyncCustomerData>();

  for (const order of orders) {
    const telegramIdRaw = order.telegram_user_id;
    if (!telegramIdRaw) {
      continue;
    }

    const telegramId = String(telegramIdRaw);
    if (!customerMap.has(telegramId)) {
      customerMap.set(telegramId, {
        telegram_id: telegramId,
        telegram_user_id: telegramId,
        first_name: order.customer_name || 'Unknown',
        last_name: null,
        full_name: order.customer_name || 'Unknown',
        username: order.customer_telegram || null,
        language_code: 'id',
        status: 'active',
        last_interaction: order.created_at,
        created_at: order.created_at,
        updated_at: new Date().toISOString()
      });
      continue;
    }

    const existing = customerMap.get(telegramId);
    if (existing && new Date(order.created_at) > new Date(existing.last_interaction)) {
      existing.last_interaction = order.created_at;
      existing.updated_at = new Date().toISOString();
    }
  }

  return customerMap;
};

export const POST = withErrorHandler(async (_request: NextRequest) => {
  const supabase = await createServerSupabase();
  const supabaseAdmin = createServiceRoleSupabase();

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError('Unauthorized');
  }

  const syncCacheKey = `customer_sync:${user.id}`;
  const cached = getCachedExecution<Record<string, unknown>>(syncCacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  const responsePayload = await withSyncInFlight(syncCacheKey, async () => {
    const cachedAfterWait = getCachedExecution<Record<string, unknown>>(syncCacheKey);
    if (cachedAfterWait) {
      return cachedAfterWait;
    }

    const { data: profile, error: profileError } = await supabase.from('profiles').select('id').eq('user_id', user.id).single();

    if (profileError || !profile) {
      throw new NotFoundError('Profile');
    }

    const { data: stores, error: storesError } = await supabase.from('stores').select('id').eq('user_id', user.id);

    if (storesError) {
      throw new Error('Failed to fetch stores');
    }

    if (!stores || stores.length === 0) {
      const noStoresPayload = {
        success: true,
        message: 'No stores found for user',
        synced_customers: 0
      };
      setCachedExecution(syncCacheKey, noStoresPayload, SYNC_EXECUTION_CACHE_TTL_MS);
      return noStoresPayload;
    }

    const storeIds = getStoreIds(stores);

    const { data: orders, error: ordersError } = await supabaseAdmin
      .from('orders')
      .select(
        `
          customer_id,
          telegram_user_id,
          customer_name,
          customer_telegram,
          created_at
        `
      )
      .in('store_id', storeIds)
      .not('customer_id', 'is', null);

    if (ordersError) {
      throw new Error('Failed to fetch orders');
    }

    if (!orders || orders.length === 0) {
      const noOrdersPayload = {
        success: true,
        message: 'No orders found',
        synced_customers: 0
      };
      setCachedExecution(syncCacheKey, noOrdersPayload, SYNC_EXECUTION_CACHE_TTL_MS);
      return noOrdersPayload;
    }

    const customerMap = buildCustomerMap(orders as SyncOrder[]);

    let syncedCount = 0;
    let errorCount = 0;
    const syncResults: SyncResult[] = [];

    for (const [telegramId, customerData] of customerMap) {
      try {
        const { data: existingCustomer, error: checkError } = await supabaseAdmin.from('customers').select('id, telegram_id, updated_at').eq('telegram_id', telegramId).single();

        if (checkError && checkError.code !== 'PGRST116') {
          errorCount++;
          continue;
        }

        if (existingCustomer) {
          const existingUpdated = new Date(existingCustomer.updated_at);
          const newUpdated = new Date(customerData.updated_at);

          if (newUpdated > existingUpdated) {
            const { error: updateError } = await supabaseAdmin
              .from('customers')
              .update({
                last_interaction: customerData.last_interaction,
                updated_at: customerData.updated_at
              })
              .eq('id', existingCustomer.id);

            if (updateError) {
              errorCount++;
            } else {
              syncedCount++;
              syncResults.push({
                telegram_id: telegramId,
                action: 'updated',
                name: customerData.first_name
              });
            }
          } else {
            syncResults.push({
              telegram_id: telegramId,
              action: 'skipped',
              name: customerData.first_name,
              reason: 'existing data is newer'
            });
          }
        } else {
          const { error: insertError } = await supabaseAdmin.from('customers').insert(customerData);

          if (insertError) {
            errorCount++;
          } else {
            syncedCount++;
            syncResults.push({
              telegram_id: telegramId,
              action: 'created',
              name: customerData.first_name
            });
          }
        }
      } catch (_error) {
        errorCount++;
      }
    }

    for (const [telegramId] of customerMap) {
      try {
        await updateCustomerStats(telegramId, storeIds);
      } catch (_error) {
      }
    }

    const payload = {
      success: true,
      message: `Customer sync completed: ${syncedCount} customers synced, ${errorCount} errors`,
      synced_customers: syncedCount,
      error_count: errorCount,
      total_found: customerMap.size,
      results: syncResults.slice(0, 10)
    };

    setCachedExecution(syncCacheKey, payload, SYNC_EXECUTION_CACHE_TTL_MS);
    return payload;
  });

  return NextResponse.json(responsePayload);
});

async function updateCustomerStats(telegramId: string, storeIds: string[]) {
  try {
    const supabaseAdmin = createServiceRoleSupabase();

    const { data: orders } = await supabaseAdmin
      .from('orders')
      .select('total_amount, payment_status, created_at')
      .eq('telegram_user_id', telegramId)
      .in('store_id', storeIds);

    if (!orders) return;

    const paidOrders = orders.filter(order => order.payment_status === 'paid');
    const totalOrders = paidOrders.length;
    const totalSpent = paidOrders.reduce((sum, order) => sum + Number(order.total_amount), 0);

    await supabaseAdmin
      .from('customers')
      .update({
        total_orders: totalOrders,
        total_spent: totalSpent,
        updated_at: new Date().toISOString()
      })
      .eq('telegram_id', telegramId);
  } catch (error) {
    logger.error(`Error updating customer stats for ${telegramId}:`, error);
  }
}

