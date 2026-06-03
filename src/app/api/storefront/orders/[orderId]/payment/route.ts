import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createPayment, getActiveGateway } from '@/lib/payment-gateway';
import type { PaymentMethod as GatewayPaymentMethod } from '@/lib/payment-gateway';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonRecord = Record<string, unknown>;

type StoreRow = {
  id: string;
  name: string | null;
  logo_url: string | null;
};

type CustomerRow = {
  email: string | null;
  phone: string | null;
};

type OrderItemRow = {
  id: string;
  product_name: string | null;
  variant_name: string | null;
  quantity: number | null;
  price: number | string | null;
  total: number | string | null;
};

type OrderRow = {
  id: string;
  user_name: string | null;
  customer_id: string | null;
  total_amount: number | string | null;
  status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  metadata: JsonRecord | null;
  created_at: string | null;
  stores: StoreRow | StoreRow[] | null;
  customers: CustomerRow | CustomerRow[] | null;
  order_items: OrderItemRow[] | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 15_000;
const GATEWAY_CACHE_TTL_MS = 20_000;
const ORDER_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const orderCache = new Map<string, CacheEntry<OrderRow>>();
const gatewayCache = new Map<string, CacheEntry<'sekalipay' | 'sakurupiah'>>();
const orderInFlight = new Map<string, Promise<OrderRow | null>>();
const gatewayInFlight = new Map<string, Promise<'sekalipay' | 'sakurupiah'>>();
const paymentCreationInFlight = new Map<string, Promise<JsonRecord>>();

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
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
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
          id,
          user_name,
          customer_id,
          total_amount,
          status,
          payment_status,
          payment_method,
          metadata,
          created_at,
          stores (
            id,
            name,
            logo_url
          ),
          customers (
            email,
            phone
          ),
          order_items (
            id,
            product_name,
            variant_name,
            quantity,
            price,
            total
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

async function getActiveGatewayCached(): Promise<'sekalipay' | 'sakurupiah'> {
  const cacheKey = 'active-gateway';
  const cached = getFromCache(gatewayCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = gatewayInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<'sekalipay' | 'sakurupiah'> => {
    const gateway = await getActiveGateway();
    setCache(gatewayCache, cacheKey, gateway, GATEWAY_CACHE_TTL_MS);
    return gateway;
  })();

  gatewayInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    gatewayInFlight.delete(cacheKey);
  }
}

function normalizePaymentMethod(input: string | null): string {
  const source = (input ?? 'QRIS').toLowerCase();
  if (source.includes('qrisrealtime')) {
    return 'QRISREALTIME';
  }
  if (source.includes('qris')) {
    return 'QRIS';
  }
  return input ?? 'QRIS';
}

function hasExistingPayment(metadata: JsonRecord): boolean {
  return Boolean(metadata.qr_url || metadata.qr_link || metadata.qr_code || metadata.payment_link || metadata.invoice);
}

async function ensurePaymentMetadata(order: OrderRow): Promise<JsonRecord> {
  const metadata = asRecord(order.metadata);
  if (hasExistingPayment(metadata)) {
    return metadata;
  }

  const inFlight = paymentCreationInFlight.get(order.id);
  if (inFlight) {
    return inFlight;
  }

  const creator = (async (): Promise<JsonRecord> => {
    logger.dev('[GetPayment] No existing payment found, creating new payment for order:', order.id);

    const gateway = await getActiveGatewayCached();
    logger.dev('[GetPayment] Active gateway:', gateway);

    const customer = firstFromRelation(order.customers);
    const customerEmail = toStringValue(customer?.email, toStringValue(metadata.customer_email));
    const customerPhone = toStringValue(customer?.phone, toStringValue(metadata.customer_phone));
    const customerName = toStringValue(metadata.customer_name, order.user_name ?? 'Customer');

    const baseAmount = toNumber(order.total_amount);
    const timestamp = Date.now();
    const refId = `WEB-${order.id.substring(0, 8)}-${timestamp}`;
    const paymentMethod = normalizePaymentMethod(order.payment_method);

    const paymentResult = await createPayment({
      amount: baseAmount,
      ref_id: refId,
      payment_method: paymentMethod as unknown as GatewayPaymentMethod,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone || `0812${timestamp.toString().slice(-8)}`,
      description: `Order ${order.id.substring(0, 8).toUpperCase()}`,
      metadata: {
        order_id: order.id,
        source: 'web_checkout'
      }
    });

    logger.dev('[GetPayment] Payment created via', gateway, ':', paymentResult.invoice);

    const updatedMetadata: JsonRecord = {
      ...metadata,
      gateway,
      invoice: paymentResult.invoice,
      payment_ref_id: paymentResult.ref_id,
      payment_trx_id: paymentResult.invoice,
      payment_method: paymentResult.payment_code,
      qr_url: paymentResult.qr_link,
      qr_link: paymentResult.qr_link,
      payment_link: paymentResult.payment_link,
      checkout_url: paymentResult.payment_link,
      customer_fee: paymentResult.fee,
      total_with_fee: paymentResult.total,
      expired_at: paymentResult.expired_at,
      gateway_ref_id: refId,
      sekalipay_invoice: gateway === 'sekalipay' ? paymentResult.invoice : undefined,
      sekalipay_ref_id: gateway === 'sekalipay' ? refId : undefined,
      sakurupiah_merchant_ref: gateway === 'sakurupiah' ? refId : undefined,
      sakurupiah_trx_id: gateway === 'sakurupiah' ? paymentResult.invoice : undefined
    };

    const supabase = createServiceRoleSupabase();
    const { error: updateError } = await supabase
      .from('orders')
      .update({
        metadata: updatedMetadata,
        total_amount: paymentResult.total
      })
      .eq('id', order.id);

    if (updateError) {
      logger.error(' [GetPayment] Failed to update order metadata:', updateError);
    }

    const updatedOrder: OrderRow = {
      ...order,
      metadata: updatedMetadata,
      total_amount: paymentResult.total
    };
    setCache(orderCache, `order:${order.id}`, updatedOrder, ORDER_CACHE_TTL_MS);

    return updatedMetadata;
  })();

  paymentCreationInFlight.set(order.id, creator);
  try {
    return await creator;
  } finally {
    paymentCreationInFlight.delete(order.id);
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const { orderId } = await params;

    if (!orderId) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    if (!ORDER_UUID_REGEX.test(orderId)) {
      return NextResponse.json({ success: false, error: 'Invalid order ID format' }, { status: 400 });
    }

    let order: OrderRow | null;
    try {
      order = await loadOrder(orderId);
    } catch (orderError) {
      logger.error(' [GetPayment] Database error:', orderError);
      return NextResponse.json({ success: false, error: 'Failed to fetch order' }, { status: 500 });
    }

    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    let metadata: JsonRecord;
    try {
      metadata = await ensurePaymentMetadata(order);
    } catch (createErr) {
      logger.error(' [GetPayment] Create payment error:', createErr);
      return NextResponse.json({ success: false, error: 'Failed to create payment. Please try again.' }, { status: 500 });
    }

    if (hasExistingPayment(asRecord(order.metadata))) {
      logger.dev('[GetPayment] Using existing payment for order:', orderId);
    }

    const baseAmount = toNumber(order.total_amount);
    const customerFee = toNumber(metadata.customer_fee ?? metadata.payment_fee ?? 0);
    const totalWithFee = toNumber(metadata.total_with_fee ?? metadata.total ?? order.total_amount ?? baseAmount);
    const customer = firstFromRelation(order.customers);
    const store = firstFromRelation(order.stores);
    const customerEmail = toStringValue(customer?.email, toStringValue(metadata.customer_email));
    const orderItems = Array.isArray(order.order_items) ? order.order_items : [];

    const paymentData = {
      id: order.id,
      invoice: toStringValue(metadata.invoice, toStringValue(metadata.payment_ref_id, `ORDER-${order.id.substring(0, 8).toUpperCase()}`)),
      store_name: toStringValue(store?.name, 'Store'),
      customer_email: customerEmail,
      total_amount: baseAmount,
      payment_fee: customerFee,
      total_with_fee: totalWithFee,
      payment_status: order.payment_status || 'pending',
      payment_method: toStringValue(metadata.payment_method, order.payment_method || 'QRIS'),
      gateway: toStringValue(metadata.gateway, 'unknown'),
      items: orderItems.map((item) => ({
        name: item.variant_name ? `${item.product_name || ''} - ${item.variant_name}` : (item.product_name ?? ''),
        quantity: typeof item.quantity === 'number' ? item.quantity : 0,
        price: toNumber(item.price),
        total: toNumber(item.total)
      })),
      qr_link: (metadata.qr_url ?? metadata.qr_link ?? metadata.qr_code ?? null) as string | null,
      payment_link: (metadata.payment_link ?? metadata.checkout_url ?? null) as string | null,
      expired_at: toStringValue(metadata.expired_at, new Date(Date.now() + 30 * 60 * 1000).toISOString())
    };

    logger.dev('[GetPayment] Returning payment data for order:', orderId, {
      hasQR: Boolean(paymentData.qr_link),
      gateway: paymentData.gateway,
      status: paymentData.payment_status
    });

    return NextResponse.json({
      success: true,
      payment: paymentData
    });
  } catch (error) {
    logger.error(' [GetPayment] Error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
