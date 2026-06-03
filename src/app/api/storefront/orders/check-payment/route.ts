import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getInternalApiUrl } from '@/lib/url-utils';

type JsonRecord = Record<string, unknown>;

type OrderRow = {
  id: string;
  payment_status: string | null;
  access_pin: string | null;
  metadata: JsonRecord | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 12_000;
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
    const { data, error } = await supabase.from('orders').select('id, payment_status, access_pin, metadata').eq('id', orderId).single();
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

function isPaidStatus(status: string | null): boolean {
  return status === 'paid' || status === 'confirmed';
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const orderId = toStringValue(body.order_id);

    if (!orderId) {
      return NextResponse.json(
        { success: false, error: 'Order ID is required' },
        { status: 400 }
      );
    }

    const order = await loadOrder(orderId);
    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Order not found' },
        { status: 404 }
      );
    }

    if (isPaidStatus(order.payment_status)) {
      return NextResponse.json({
        success: true,
        status: 'paid',
        order: {
          id: order.id,
          payment_status: order.payment_status,
          access_pin: order.access_pin
        }
      });
    }

    const metadata = asRecord(order.metadata);
    const trxId = toStringValue(metadata.payment_trx_id);

    if (!trxId) {
      return NextResponse.json(
        { success: false, error: 'Payment not initiated' },
        { status: 400 }
      );
    }

    const sakurupiahUrl = process.env.SAKURUPIAH_API_URL || process.env.SAKURUPIAH_BASE_URL || '';
    const sakurupiahKey = process.env.SAKURUPIAH_API_KEY;

    const response = await fetch(`${sakurupiahUrl}/qris/check/${trxId}`, {
      headers: {
        'Authorization': `Bearer ${sakurupiahKey}`
      }
    });

    if (!response.ok) {
      return NextResponse.json(
        { success: false, error: 'Failed to check payment status' },
        { status: 500 }
      );
    }

    const result = (await response.json()) as { success?: boolean; data?: { status?: string } };

    if (result.success && result.data) {
      const paymentStatus = result.data.status;

      if (paymentStatus === 'paid' || paymentStatus === 'settlement') {
        const supabase = createServiceRoleSupabase();
        await supabase
          .from('orders')
          .update({
            payment_status: 'paid',
            status: 'confirmed',
            metadata: {
              ...metadata,
              paid_at: new Date().toISOString()
            }
          })
          .eq('id', orderId);

        clearOrderCache(orderId);

        try {
          await fetch(getInternalApiUrl('/api/storefront/orders/send-pin'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ order_id: orderId })
          });
        } catch (e) {
          logger.error('Failed to send PIN email:', e);
        }

        return NextResponse.json({
          success: true,
          status: 'paid',
          order: {
            id: order.id,
            payment_status: 'paid',
            access_pin: order.access_pin
          }
        });
      }

      return NextResponse.json({
        success: true,
        status: paymentStatus,
        order: {
          id: order.id,
          payment_status: order.payment_status
        }
      });
    }

    return NextResponse.json({
      success: true,
      status: 'pending',
      order: {
        id: order.id,
        payment_status: order.payment_status
      }
    });
  } catch (error) {
    logger.error('Check payment error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
