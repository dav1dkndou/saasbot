import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

type JsonRecord = Record<string, unknown>;

type ProductRow = {
  id: string;
  name: string | null;
  description: string | null;
  product_type: string | null;
  image_url: string | null;
};

type ProductVariantRow = {
  id: string;
  name: string | null;
  description: string | null;
};

type OrderItemRow = {
  id: string;
  product_name: string | null;
  variant_name: string | null;
  quantity: number | null;
  price: number | string | null;
  total: number | string | null;
  variant_id: string | null;
  product_id: string | null;
  products: ProductRow | null;
  product_variants: ProductVariantRow | null;
};

type StoreRow = {
  id: string;
  name: string | null;
  logo_url: string | null;
};

type OrderRow = {
  id: string;
  user_name: string | null;
  email: string | null;
  total_amount: number | string | null;
  status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  created_at: string | null;
  metadata: JsonRecord | null;
  order_items: OrderItemRow[] | null;
  stores: StoreRow | StoreRow[] | null;
};

type ProductAccountRow = {
  id: string;
  email: string | null;
  password: string | null;
  notes: string | null;
  variant_id: string | null;
  product_id: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 15_000;
const ACCOUNT_CACHE_TTL_MS = 10_000;

const orderCache = new Map<string, CacheEntry<OrderRow>>();
const accountsCache = new Map<string, CacheEntry<ProductAccountRow[]>>();
const orderInFlight = new Map<string, Promise<OrderRow | null>>();
const accountsInFlight = new Map<string, Promise<ProductAccountRow[]>>();

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonRecord;
}

function firstFromRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) {
    return null;
  }
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toStringValue(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  return fallback;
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

async function loadOrder(orderId: string): Promise<OrderRow | null> {
  const cacheKey = `order:${orderId}`;
  const cached = getFromCache(orderCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = orderInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<OrderRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('orders')
      .select(
        `
          *,
          order_items (
            *,
            products (
              id,
              name,
              description,
              product_type,
              image_url
            ),
            product_variants (
              id,
              name,
              description
            )
          ),
          stores (
            id,
            name,
            logo_url
          )
        `
      )
      .eq('id', orderId)
      .single();

    if (error) {
      throw error;
    }

    if (!data) {
      return null;
    }

    const order = data as OrderRow;
    setCache(orderCache, cacheKey, order, ORDER_CACHE_TTL_MS);
    return order;
  })();

  orderInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    orderInFlight.delete(cacheKey);
  }
}

async function loadUsedAccounts(orderId: string): Promise<ProductAccountRow[]> {
  const cacheKey = `accounts:${orderId}`;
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
      .select('id, email, password, notes, variant_id, product_id')
      .eq('order_id', orderId)
      .eq('status', 'used');

    logger.dev('[OrderAPI] Digital accounts query:', { orderId, found: data?.length, error });

    const accounts = (data ?? []) as ProductAccountRow[];
    setCache(accountsCache, cacheKey, accounts, ACCOUNT_CACHE_TTL_MS);
    return accounts;
  })();

  accountsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    accountsInFlight.delete(cacheKey);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const { orderId } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    const pin = toStringValue(body.pin);

    if (!pin) {
      return NextResponse.json({ success: false, error: 'PIN is required' }, { status: 400 });
    }

    let order: OrderRow | null;
    try {
      order = await loadOrder(orderId);
    } catch {
      order = null;
    }

    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    const metadata = asRecord(order.metadata);
    const storedPin = toStringValue(metadata.pin);
    if (!storedPin || storedPin !== pin) {
      logger.dev('[OrderAPI] PIN mismatch:', { storedPin, inputPin: pin });
      return NextResponse.json({ success: false, error: 'Invalid PIN' }, { status: 401 });
    }

    const supabase = createServiceRoleSupabase();
    await supabase
      .from('orders')
      .update({
        pin_verified_at: new Date().toISOString()
      })
      .eq('id', orderId);

    const digitalAccounts: Array<{
      product_name: string;
      variant_name: string | null;
      accounts: Array<{ email: string | null; password: string | null; notes: string | null }>;
    }> = [];

    if (order.payment_status === 'paid' || order.payment_status === 'confirmed') {
      const accounts = await loadUsedAccounts(orderId);
      const orderItems = Array.isArray(order.order_items) ? order.order_items : [];

      if (accounts && accounts.length > 0) {
        for (const item of orderItems) {
          if (item.products?.product_type === 'digital') {
            const itemAccounts = accounts.filter((acc) => (item.variant_id && acc.variant_id === item.variant_id) || (!item.variant_id && acc.product_id === item.product_id));

            if (itemAccounts.length > 0) {
              digitalAccounts.push({
                product_name: item.products.name || 'Produk Digital',
                variant_name: item.product_variants?.name || null,
                accounts: itemAccounts.map((acc) => ({
                  email: acc.email,
                  password: acc.password,
                  notes: acc.notes
                }))
              });
            }
          }
        }

        if (digitalAccounts.length === 0 && accounts.length > 0) {
          digitalAccounts.push({
            product_name: 'Produk Digital',
            variant_name: null,
            accounts: accounts.map((acc) => ({
              email: acc.email,
              password: acc.password,
              notes: acc.notes
            }))
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      order: {
        id: order.id,
        order_number: order.id.substring(0, 8).toUpperCase(),
        user_name: order.user_name,
        email: order.email,
        total_amount: order.total_amount,
        status: order.status,
        payment_status: order.payment_status,
        payment_method: order.payment_method,
        created_at: order.created_at,
        metadata,
        store: firstFromRelation(order.stores),
        items: (order.order_items ?? []).map((item) => ({
          id: item.id,
          product_name: item.product_name,
          variant_name: item.variant_name,
          quantity: item.quantity,
          price: item.price,
          total: item.total,
          product_type: item.products?.product_type,
          image_url: item.products?.image_url
        })),
        digital_accounts: digitalAccounts
      }
    });
  } catch (error) {
    logger.error('Get order error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
