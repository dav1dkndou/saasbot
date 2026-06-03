import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getCustomerSession } from '@/lib/storefront-auth';
import { decrypt } from '@/lib/encryption';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BotRow = {
  id: string | number;
  name: string | null;
  slug: string | null;
};

type StoreRow = {
  id: string | number;
};

type CustomerRow = {
  first_name: string | null;
  telegram_id: number | null;
  balance: number | string | null;
  total_orders: number | null;
  total_spent: number | string | null;
  is_admin: boolean | null;
};

type OrderItemRow = {
  id: string;
  product_id: string | null;
  product_name: string | null;
  variant_id: string | null;
  variant_name: string | null;
  quantity: number | null;
  price: number | string | null;
  total: number | string | null;
};

type OrderRow = {
  id: string;
  total_amount: number | string | null;
  currency: string | null;
  status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  notes: string | null;
  created_at: string | null;
  updated_at: string | null;
  order_items: OrderItemRow[] | null;
};

type ProductAccountRow = {
  id: string;
  order_id: string | null;
  product_id: string | null;
  email: string | null;
  password: string | null;
  status: string | null;
  used_at: string | null;
  expired_date: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const BOT_CACHE_TTL_MS = 60_000;
const STORE_CACHE_TTL_MS = 60_000;
const CUSTOMER_CACHE_TTL_MS = 20_000;
const METRICS_CACHE_TTL_MS = 15_000;
const ORDERS_CACHE_TTL_MS = 10_000;
const ACCOUNTS_CACHE_TTL_MS = 10_000;

const botCache = new Map<string, CacheEntry<BotRow>>();
const storeCache = new Map<string, CacheEntry<StoreRow>>();
const customerCache = new Map<string, CacheEntry<CustomerRow>>();
const metricsCache = new Map<string, CacheEntry<{ totalCount: number; paidCount: number; totalSpent: number }>>();
const ordersCache = new Map<string, CacheEntry<OrderRow[]>>();
const accountsCache = new Map<string, CacheEntry<ProductAccountRow[]>>();

const botInFlight = new Map<string, Promise<BotRow | null>>();
const storeInFlight = new Map<string, Promise<StoreRow | null>>();
const customerInFlight = new Map<string, Promise<CustomerRow | null>>();
const metricsInFlight = new Map<string, Promise<{ totalCount: number; paidCount: number; totalSpent: number }>>();
const ordersInFlight = new Map<string, Promise<OrderRow[]>>();
const accountsInFlight = new Map<string, Promise<ProductAccountRow[]>>();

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
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function normalizeSlug(slug: string | null): string | null {
  if (!slug) {
    return null;
  }
  const normalized = slug.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function parsePositiveInt(value: string | null, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return parsed;
}

function shouldAttemptDecryptEmail(value: string | null): boolean {
  return Boolean(value && value.length > 20 && !value.includes('@'));
}

function shouldAttemptDecryptPassword(value: string | null): boolean {
  return Boolean(value && value.length > 20 && !value.includes(' '));
}

async function loadBotBySlug(botSlug: string): Promise<BotRow | null> {
  const cacheKey = `bot:${botSlug}`;
  const cached = getFromCache(botCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = botInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<BotRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('bots').select('id, name, slug').eq('slug', botSlug).single();
    if (error || !data) {
      return null;
    }

    const bot = data as BotRow;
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

async function loadStoreByBotId(botId: string): Promise<StoreRow | null> {
  const cacheKey = `store:${botId}`;
  const cached = getFromCache(storeCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = storeInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<StoreRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('stores').select('id').eq('bot_id', botId).single();
    if (error || !data) {
      return null;
    }

    const store = data as StoreRow;
    setCache(storeCache, cacheKey, store, STORE_CACHE_TTL_MS);
    return store;
  })();

  storeInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    storeInFlight.delete(cacheKey);
  }
}

async function loadCustomer(botId: string, telegramId: number): Promise<CustomerRow | null> {
  const cacheKey = `customer:${botId}:${telegramId}`;
  const cached = getFromCache(customerCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = customerInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<CustomerRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('customers')
      .select('first_name, telegram_id, balance, total_orders, total_spent, is_admin')
      .eq('bot_id', botId)
      .eq('telegram_id', telegramId)
      .single();

    if (error || !data) {
      return null;
    }

    const customer = data as CustomerRow;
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

async function loadOrderMetrics(telegramId: number, storeId: string): Promise<{ totalCount: number; paidCount: number; totalSpent: number }> {
  const cacheKey = `metrics:${telegramId}:${storeId}`;
  const cached = getFromCache(metricsCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = metricsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<{ totalCount: number; paidCount: number; totalSpent: number }> => {
    const supabase = createServiceRoleSupabase();

    const [{ count: totalCount }, { count: totalOrdersCount }, { data: paidOrders }] = await Promise.all([
      supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('telegram_user_id', telegramId)
        .eq('store_id', storeId),
      supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('telegram_user_id', telegramId)
        .eq('store_id', storeId)
        .in('payment_status', ['paid', 'confirmed']),
      supabase
        .from('orders')
        .select('total_amount')
        .eq('telegram_user_id', telegramId)
        .eq('store_id', storeId)
        .in('payment_status', ['paid', 'confirmed'])
    ]);

    const totalSpent = (paidOrders ?? []).reduce((sum, order) => {
      return sum + toNumber((order as { total_amount: number | string | null }).total_amount, 0);
    }, 0);

    const result = {
      totalCount: totalCount || 0,
      paidCount: totalOrdersCount || 0,
      totalSpent
    };

    setCache(metricsCache, cacheKey, result, METRICS_CACHE_TTL_MS);
    return result;
  })();

  metricsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    metricsInFlight.delete(cacheKey);
  }
}

async function loadOrders(telegramId: number, storeId: string, offset: number, limit: number): Promise<OrderRow[]> {
  const cacheKey = `orders:${telegramId}:${storeId}:${offset}:${limit}`;
  const cached = getFromCache(ordersCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = ordersInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<OrderRow[]> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('orders')
      .select(`
        id,
        total_amount,
        currency,
        status,
        payment_status,
        payment_method,
        notes,
        created_at,
        updated_at,
        order_items (
          id,
          product_id,
          product_name,
          variant_id,
          variant_name,
          quantity,
          price,
          total
        )
      `)
      .eq('telegram_user_id', telegramId)
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      throw error;
    }

    const orders = (data ?? []) as OrderRow[];
    setCache(ordersCache, cacheKey, orders, ORDERS_CACHE_TTL_MS);
    return orders;
  })();

  ordersInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    ordersInFlight.delete(cacheKey);
  }
}

async function loadProductAccounts(orderIds: string[]): Promise<ProductAccountRow[]> {
  if (orderIds.length === 0) {
    return [];
  }

  const cacheKey = `accounts:${orderIds.join(',')}`;
  const cached = getFromCache(accountsCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = accountsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<ProductAccountRow[]> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('product_accounts')
      .select('id, order_id, product_id, email, password, status, used_at, expired_date')
      .in('order_id', orderIds);

    if (error) {
      logger.error('Error fetching accounts:', error);
      return [];
    }

    const accounts = ((data ?? []) as ProductAccountRow[]).filter((account) => Boolean(account.order_id));
    setCache(accountsCache, cacheKey, accounts, ACCOUNTS_CACHE_TTL_MS);
    return accounts;
  })();

  accountsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    accountsInFlight.delete(cacheKey);
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getCustomerSession();

    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized', requiresAuth: true },
        { status: 401 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const botSlug = normalizeSlug(searchParams.get('bot_slug'));
    const page = parsePositiveInt(searchParams.get('page'), 1);
    const limit = parsePositiveInt(searchParams.get('limit'), 2);
    const offset = (page - 1) * limit;

    if (!botSlug) {
      return NextResponse.json(
        { success: false, error: 'Bot slug is required' },
        { status: 400 }
      );
    }

    const bot = await loadBotBySlug(botSlug);

    if (!bot) {
      return NextResponse.json(
        { success: false, error: 'Store not found' },
        { status: 404 }
      );
    }

    const botId = String(bot.id);

    const store = await loadStoreByBotId(botId);

    if (!store) {
      return NextResponse.json(
        { success: false, error: 'Store configuration not found' },
        { status: 404 }
      );
    }

    if (session.botId !== botId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized for this store' },
        { status: 403 }
      );
    }

    const customer = await loadCustomer(botId, session.telegramId);

    if (!customer) {
      return NextResponse.json(
        { success: false, error: 'Customer not found' },
        { status: 404 }
      );
    }

    const storeId = String(store.id);

    let orders: OrderRow[] = [];
    try {
      orders = await loadOrders(session.telegramId, storeId, offset, limit);
    } catch (ordersError) {
      logger.error('Failed to fetch orders:', ordersError);
      return NextResponse.json(
        { success: false, error: 'Failed to fetch orders' },
        { status: 500 }
      );
    }

    const orderIds = orders.map((order) => order.id);
    const productAccounts = await loadProductAccounts(orderIds);
    const metrics = await loadOrderMetrics(session.telegramId, storeId);

    const formattedOrders = orders.map((order) => {
      const orderAccounts = productAccounts
        .filter((account) => account.order_id === order.id)
        .map((account) => {
          try {
            let decryptedEmail = account.email;
            let decryptedPassword = account.password;

            if (shouldAttemptDecryptEmail(account.email)) {
              try {
                decryptedEmail = decrypt(account.email as string);
              } catch {
                decryptedEmail = account.email;
              }
            }

            if (shouldAttemptDecryptPassword(account.password)) {
              try {
                decryptedPassword = decrypt(account.password as string);
              } catch {
                decryptedPassword = account.password;
              }
            }

            return {
              id: account.id,
              product_id: account.product_id,
              email: decryptedEmail,
              password: decryptedPassword,
              status: account.status,
              used_at: account.used_at,
              expired_date: account.expired_date
            };
          } catch (decryptError) {
            logger.error('Failed to process account:', decryptError);
            return {
              id: account.id,
              product_id: account.product_id,
              email: account.email || 'N/A',
              password: account.password || 'N/A',
              status: account.status,
              used_at: account.used_at,
              expired_date: account.expired_date,
              error: 'Processing failed'
            };
          }
        });

      return {
        id: order.id,
        total_amount: toNumber(order.total_amount),
        currency: order.currency,
        status: order.status,
        payment_status: order.payment_status,
        payment_method: order.payment_method,
        notes: order.notes,
        created_at: order.created_at,
        updated_at: order.updated_at,
        items: (order.order_items || []).map((item) => ({
          id: item.id,
          product_id: item.product_id,
          product_name: item.product_name,
          variant_id: item.variant_id,
          variant_name: item.variant_name,
          quantity: item.quantity,
          price: toNumber(item.price),
          total: toNumber(item.total)
        })),
        accounts: orderAccounts
      };
    });

    return NextResponse.json({
      success: true,
      orders: formattedOrders,
      pagination: {
        page,
        limit,
        total: metrics.totalCount,
        total_pages: Math.ceil(metrics.totalCount / limit)
      },
      customer: {
        first_name: customer.first_name,
        telegram_id: customer.telegram_id,
        balance: customer.balance,
        total_orders: metrics.paidCount,
        total_spent: metrics.totalSpent,
        is_admin: customer.is_admin
      }
    });
  } catch (error) {
    logger.error('Get orders error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
