import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { sendOrderPinEmail } from '@/lib/email';

type ProductRelation = { name: string | null };

type OrderItemRow = {
  quantity: number | null;
  price: number | null;
  products: ProductRelation | ProductRelation[] | null;
};

type StoreRow = {
  store_name?: string | null;
  name?: string | null;
  slug?: string | null;
};

type OrderRow = {
  id: string;
  email: string | null;
  access_pin: string | null;
  order_number: string | null;
  subtotal: number | null;
  admin_fee: number | null;
  total_amount: number | null;
  stores: StoreRow | StoreRow[] | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 15_000;
const ITEMS_CACHE_TTL_MS = 15_000;

const orderCache = new Map<string, CacheEntry<OrderRow>>();
const orderItemsCache = new Map<string, CacheEntry<OrderItemRow[]>>();
const orderInFlight = new Map<string, Promise<OrderRow | null>>();
const orderItemsInFlight = new Map<string, Promise<OrderItemRow[]>>();

function toStringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function firstFromRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) {
    return null;
  }
  return Array.isArray(value) ? (value[0] ?? null) : value;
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
    const { data, error } = await supabase.from('orders').select('id, email, access_pin, order_number, subtotal, admin_fee, total_amount, stores(*)').eq('id', orderId).single();
    if (error || !data) {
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

async function loadOrderItems(orderId: string): Promise<OrderItemRow[]> {
  const cacheKey = `order-items:${orderId}`;
  const cached = getFromCache(orderItemsCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = orderItemsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<OrderItemRow[]> => {
    const supabase = createServiceRoleSupabase();
    const { data } = await supabase.from('order_items').select('quantity, price, products(name)').eq('order_id', orderId);
    const rows = (data ?? []) as OrderItemRow[];
    setCache(orderItemsCache, cacheKey, rows, ITEMS_CACHE_TTL_MS);
    return rows;
  })();

  orderItemsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    orderItemsInFlight.delete(cacheKey);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const orderId = toStringValue(body.order_id);

    if (!orderId) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    const order = await loadOrder(orderId);

    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    if (!order.email) {
      return NextResponse.json({ success: false, error: 'No email associated with this order' }, { status: 400 });
    }

    const orderItems = await loadOrderItems(orderId);

    const items = orderItems.map(item => ({
      name: toStringValue(firstFromRelation(item.products)?.name, 'Product'),
      quantity: item.quantity || 1,
      price: item.price || 0
    }));

    const store = firstFromRelation(order.stores);
    const storeName = toStringValue(store?.store_name, toStringValue(store?.name, 'Store'));
    const storeSlug = toStringValue(store?.slug);
    const orderNumber = order.order_number || order.id.substring(0, 8).toUpperCase();
    const accessPin = toStringValue(order.access_pin);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || '';
    const orderLink = `${baseUrl}/store/${storeSlug}/order/${order.id}`;

    try {
      await sendOrderPinEmail({
        to: order.email,
        storeName,
        orderNumber,
        pin: accessPin,
        orderLink,
        items,
        subtotal: order.subtotal || 0,
        fee: order.admin_fee || 0,
        total: order.total_amount || 0
      });

      logger.dev('[Storefront] PIN email sent successfully to:', order.email);

      return NextResponse.json({
        success: true,
        message: 'PIN sent to email successfully'
      });
    } catch (emailError) {
      logger.error(' [Storefront] Failed to send email:', emailError);

      return NextResponse.json({
        success: true,
        message: 'Order processed but email sending failed',
        warning: 'Email could not be sent. Please check email configuration.',
        ...(process.env.NODE_ENV === 'development' && {
          debug: {
            pin: order.access_pin,
            email: order.email,
            error: emailError instanceof Error ? emailError.message : 'Unknown error'
          }
        })
      });
    }
  } catch (error) {
    logger.error('Send PIN error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
