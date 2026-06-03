import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

type JsonRecord = Record<string, unknown>;

type OrderRow = {
  id: string;
  total_amount: number | string;
  user_name: string | null;
  email: string | null;
  metadata: JsonRecord | null;
};

type FeeConfig = {
  paymentMethod: string;
  feePercentage: number;
  extraFee: number;
  adjustedAmount: number;
};

type SakurupiahCreateRequest = {
  user_id: number;
  ref_id: string;
  method: string;
  amount: number;
  phone: string;
  name: string;
  email: string;
  merchant_fee: number;
};

type SakurupiahCreateResponse = {
  success?: boolean;
  message?: string;
  data?: {
    trx_id?: string;
    qr_code?: string;
    qr_url?: string;
    fee?: string | number;
    total?: string | number;
    expired_at?: string;
  };
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 15_000;
const orderCache = new Map<string, CacheEntry<OrderRow>>();
const orderInFlight = new Map<string, Promise<OrderRow | null>>();
const paymentCreationInFlight = new Map<string, Promise<Response>>();

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonRecord;
}

function toStringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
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
    const { data, error } = await supabase
      .from('orders')
      .select('id, total_amount, user_name, email, metadata')
      .eq('id', orderId)
      .single();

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

function resolveFeeConfig(baseAmount: number): FeeConfig | null {
  let adjustedAmount = baseAmount;

  if (adjustedAmount < 100) {
    adjustedAmount = 100;
  }

  if (adjustedAmount < 500) {
    return { paymentMethod: 'QRIS2', feePercentage: 0.009, extraFee: 0, adjustedAmount };
  }

  if (adjustedAmount < 175000) {
    return { paymentMethod: 'QRIS2', feePercentage: 0.009, extraFee: 0, adjustedAmount };
  }

  if (adjustedAmount <= 2000000) {
    return { paymentMethod: 'QRIS', feePercentage: 0.007, extraFee: 350, adjustedAmount };
  }

  if (adjustedAmount <= 10000000) {
    return { paymentMethod: 'QRIS2', feePercentage: 0.009, extraFee: 0, adjustedAmount };
  }

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const orderId = toStringValue(body.order_id);

    if (!orderId) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    const runningProcess = paymentCreationInFlight.get(orderId);
    if (runningProcess) {
      return runningProcess;
    }

    const processPromise = (async (): Promise<Response> => {
      const order = await loadOrder(orderId);

      if (!order) {
        return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
      }

      const baseAmount = toNumber(order.total_amount);
      const feeConfig = resolveFeeConfig(baseAmount);

      if (!feeConfig) {
        return NextResponse.json({ success: false, error: 'Amount exceeds maximum limit of Rp 10,000,000' }, { status: 400 });
      }

      const timestamp = Date.now();
      const refId = `WEB-${orderId.substring(0, 8)}-${timestamp}`;
      const metadata = asRecord(order.metadata);

      const sakurupiahRequest: SakurupiahCreateRequest = {
        user_id: 1,
        ref_id: refId,
        method: feeConfig.paymentMethod,
        amount: feeConfig.adjustedAmount,
        phone: toStringValue(metadata.customer_phone, process.env.DEFAULT_PHONE_FALLBACK || '628000000000'),
        name: order.user_name || 'Customer',
        email: order.email || 'customer@example.com',
        merchant_fee: 2
      };

      logger.dev('[Storefront] Creating QRIS payment:', sakurupiahRequest);

      const sakurupiahUrl = process.env.SAKURUPIAH_API_URL || process.env.SAKURUPIAH_BASE_URL || '';
      const sakurupiahKey = process.env.SAKURUPIAH_API_KEY;

      if (!sakurupiahKey) {
        return NextResponse.json({ success: false, error: 'Payment gateway not configured' }, { status: 500 });
      }

      const response = await fetch(`${sakurupiahUrl}/qris/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sakurupiahKey}`
        },
        body: JSON.stringify(sakurupiahRequest)
      });

      if (!response.ok) {
        const errorText = await response.text();
        logger.error(' [Storefront] Sakurupiah error:', errorText);
        return NextResponse.json({ success: false, error: 'Failed to create payment' }, { status: 500 });
      }

      const result = (await response.json()) as SakurupiahCreateResponse;

      if (!result.success || !result.data) {
        logger.error(' [Storefront] Invalid response:', result);
        return NextResponse.json({ success: false, error: result.message || 'Failed to create payment' }, { status: 500 });
      }

      const transactionData = result.data;
      const sakurupiahFee = transactionData.fee !== undefined ? toNumber(transactionData.fee, Number.NaN) : Number.NaN;
      const sakurupiahTotal = transactionData.total !== undefined ? toNumber(transactionData.total, Number.NaN) : Number.NaN;
      const calculatedFee = Math.ceil(baseAmount * feeConfig.feePercentage) + feeConfig.extraFee;
      const customerFee = Number.isFinite(sakurupiahFee) ? sakurupiahFee : calculatedFee;
      const totalWithFee = Number.isFinite(sakurupiahTotal) ? sakurupiahTotal : baseAmount + customerFee;

      const supabase = createServiceRoleSupabase();
      await supabase
        .from('orders')
        .update({
          metadata: {
            ...metadata,
            payment_ref_id: refId,
            payment_trx_id: transactionData.trx_id,
            payment_method: feeConfig.paymentMethod,
            qr_code: transactionData.qr_code,
            qr_url: transactionData.qr_url,
            customer_fee: customerFee,
            total_with_fee: totalWithFee,
            expired_at: transactionData.expired_at
          }
        })
        .eq('id', orderId);

      clearOrderCache(orderId);

      logger.dev('[Storefront] Payment created:', transactionData.trx_id);

      return NextResponse.json({
        success: true,
        payment: {
          trx_id: transactionData.trx_id,
          ref_id: refId,
          qr_code: transactionData.qr_code,
          qr_url: transactionData.qr_url,
          amount: baseAmount,
          customer_fee: customerFee,
          total_amount: totalWithFee,
          expired_at: transactionData.expired_at,
          payment_method: feeConfig.paymentMethod
        }
      });
    })();

    paymentCreationInFlight.set(orderId, processPromise);

    try {
      return await processPromise;
    } finally {
      paymentCreationInFlight.delete(orderId);
    }
  } catch (error) {
    logger.error('Create payment error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
