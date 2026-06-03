import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

type JsonRecord = Record<string, unknown>;

type OrderRow = {
  id: string;
  payment_status: string | null;
  metadata: JsonRecord | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 15_000;
const orderCache = new Map<string, CacheEntry<OrderRow>>();
const orderInFlight = new Map<string, Promise<OrderRow | null>>();

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonRecord;
}

function toStringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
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

function clearOrderCache(orderId: string): void {
  orderCache.delete(`order:${orderId}`);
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
    const { data, error } = await supabase.from('orders').select('id, payment_status, metadata').eq('id', orderId).single();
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

    if (order.payment_status !== 'pending') {
      return NextResponse.json({ success: false, error: 'Cannot cancel this order' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();
    const { error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        payment_status: 'failed',
        metadata: {
          ...asRecord(order.metadata),
          cancelled_at: new Date().toISOString(),
          cancel_reason: 'Customer cancelled'
        }
      })
      .eq('id', orderId);

    if (updateError) {
      logger.error('Failed to cancel order:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to cancel order' }, { status: 500 });
    }

    clearOrderCache(orderId);

    logger.dev('[Storefront] Order cancelled:', orderId);

    return NextResponse.json({
      success: true,
      message: 'Order cancelled successfully'
    });
  } catch (error) {
    logger.error('Cancel order error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
