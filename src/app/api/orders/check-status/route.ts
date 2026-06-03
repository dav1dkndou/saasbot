import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { withErrorHandler } from '@/features/common';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type TransactionMetadata = {
  sekalipay_invoice?: string;
  order_id?: string;
  product_name?: string;
  quantity?: number;
  product_id?: string;
  variant_id?: string;
};

type BalanceTransaction = {
  id: string;
  amount: number;
  reference_id: string | null;
  metadata: TransactionMetadata | null;
};

type SekalipayStatusData = {
  status?: string;
  amount?: number;
  fee?: number;
  created_at?: string;
  paid_at?: string;
  qr_link?: string | null;
  payment_link?: string | null;
};

type SekalipayStatusResult = {
  status: boolean;
  message?: string;
  data?: SekalipayStatusData;
};

type OrderData = {
  id: string;
  product_id?: string | null;
  quantity?: number | null;
  status?: string | null;
  payment_status?: string | null;
};

type ProductData = {
  name?: string | null;
};

type OrderWithProduct = OrderData & {
  products?: ProductData;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRANSACTION_CACHE_TTL_MS = 20_000;
const SEKALIPAY_STATUS_CACHE_TTL_MS = 10_000;
const ORDER_CACHE_TTL_MS = 20_000;

const transactionCache = new Map<string, CacheEntry<BalanceTransaction | null>>();
const statusCache = new Map<string, CacheEntry<SekalipayStatusResult>>();
const orderCache = new Map<string, CacheEntry<OrderWithProduct | null>>();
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

const getTransactionByInvoice = async (invoice: string): Promise<BalanceTransaction | null> => {
  const cacheKey = `transaction:${invoice}`;
  const cached = getCached(transactionCache, cacheKey);
  if (cached !== null) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(transactionCache, cacheKey);
    if (fromCache !== null) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: transactions, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('metadata->>sekalipay_invoice', invoice);

    if (error) {
      logger.error(' [ProductStatus] Database error:', error);
      throw new Error('Database error');
    }

    const transaction = (transactions && transactions.length > 0 ? transactions[0] : null) as BalanceTransaction | null;
    setCached(transactionCache, cacheKey, transaction, TRANSACTION_CACHE_TTL_MS);
    return transaction;
  });
};

const getSekalipayStatusCached = async (invoice: string): Promise<SekalipayStatusResult> => {
  const cacheKey = `sekalipay:${invoice}`;
  const cached = getCached(statusCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(statusCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const result = (await getSekalipayPaymentStatus(invoice)) as SekalipayStatusResult;
    setCached(statusCache, cacheKey, result, SEKALIPAY_STATUS_CACHE_TTL_MS);
    return result;
  });
};

const getOrderByIdCached = async (orderId: string | null | undefined): Promise<OrderWithProduct | null> => {
  if (!orderId || !UUID_REGEX.test(orderId)) {
    return null;
  }

  const cacheKey = `order:${orderId}`;
  const cached = getCached(orderCache, cacheKey);
  if (cached !== null) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(orderCache, cacheKey);
    if (fromCache !== null) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: orderData, error: orderError } = await supabase.from('orders').select('*').eq('id', orderId).single<OrderData>();

    if (orderError || !orderData) {
      setCached(orderCache, cacheKey, null, ORDER_CACHE_TTL_MS);
      return null;
    }

    if (!orderData.product_id) {
      const orderOnly = orderData as OrderWithProduct;
      setCached(orderCache, cacheKey, orderOnly, ORDER_CACHE_TTL_MS);
      return orderOnly;
    }

    const { data: productData, error: productError } = await supabase.from('products').select('*').eq('id', orderData.product_id).single<ProductData>();

    const orderWithProduct: OrderWithProduct = {
      ...orderData,
      products: !productError && productData ? productData : undefined
    };

    setCached(orderCache, cacheKey, orderWithProduct, ORDER_CACHE_TTL_MS);
    return orderWithProduct;
  });
};

const resolveOrderForTransaction = async (transaction: BalanceTransaction): Promise<OrderWithProduct | null> => {
  const orderIdFromMetadata = transaction.metadata?.order_id;
  const orderIdFromReference = transaction.reference_id;

  logger.dev('[ProductStatus] Looking for order with IDs:', {
    metadata_order_id: orderIdFromMetadata,
    reference_id: orderIdFromReference
  });

  const fromMetadata = await getOrderByIdCached(orderIdFromMetadata);
  if (fromMetadata) {
    return fromMetadata;
  }

  const fromReference = await getOrderByIdCached(orderIdFromReference);
  if (fromReference) {
    return fromReference;
  }

  return null;
};

const sendFallbackNotification = async (
  telegramUserId: string,
  orderDetails: {
    order_id: string;
    product_name: string;
    quantity: number;
    total_amount: number;
  },
  transaction: BalanceTransaction
) => {
  try {
    const fallbackNotificationResponse = await fetch(getInternalApiUrl('/api/telegram/notify-product-delivery'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        telegram_user_id: telegramUserId,
        order_id: orderDetails.order_id,
        product_name: orderDetails.product_name,
        quantity: orderDetails.quantity,
        total_amount: orderDetails.total_amount,
        product_id: transaction.metadata?.product_id,
        variant_id: transaction.metadata?.variant_id
      })
    });

    if (fallbackNotificationResponse.ok) {
      logger.dev('[ProductStatus] Fallback notification sent successfully');
    } else {
      logger.error(' [ProductStatus] Fallback notification failed');
    }
  } catch (fallbackError) {
    logger.error(' [ProductStatus] Fallback notification error:', fallbackError);
  }
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { invoice, telegram_user_id } = await request.json();

  logger.dev('[ProductStatus] Checking payment status for invoice:', invoice);

  if (!invoice) {
    return NextResponse.json({ success: false, error: 'Invoice is required' }, { status: 400 });
  }

  const transaction = await getTransactionByInvoice(invoice);

  if (!transaction) {
    logger.error(' [ProductStatus] Transaction not found for invoice:', invoice);
    return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
  }

  logger.dev('[ProductStatus] Found transaction:', transaction.id);

  const statusResult = await getSekalipayStatusCached(invoice);

  if (!statusResult.status) {
    logger.error(' [ProductStatus] Sekalipay API error via proxy:', statusResult.message);
    return NextResponse.json({ success: false, error: 'Failed to check payment status via proxy' }, { status: 500 });
  }

  const statusData = statusResult.data;
  const paymentStatus = statusData?.status || 'pending';
  const isCompleted = isPaymentCompleted(paymentStatus);

  let orderDetails: {
    order_id: string;
    product_name: string;
    quantity: number;
    total_amount: number;
    status: string;
    payment_status: string;
  } | null = null;

  let resolvedOrder: OrderWithProduct | null = null;

  if (isCompleted) {
    resolvedOrder = await resolveOrderForTransaction(transaction);
    if (resolvedOrder) {
      orderDetails = {
        order_id: resolvedOrder.id,
        product_name: resolvedOrder.products?.name || transaction.metadata?.product_name || 'Unknown Product',
        quantity: transaction.metadata?.quantity || resolvedOrder.quantity || 1,
        total_amount: transaction.amount,
        status: resolvedOrder.status || 'confirmed',
        payment_status: resolvedOrder.payment_status || 'paid'
      };
      logger.dev('[ProductStatus] Order details prepared:', orderDetails);
    } else {
      const fallbackOrderId = transaction.metadata?.order_id || transaction.reference_id || 'unknown';
      orderDetails = {
        order_id: fallbackOrderId,
        product_name: transaction.metadata?.product_name || 'Unknown Product',
        quantity: transaction.metadata?.quantity || 1,
        total_amount: transaction.amount,
        status: 'confirmed',
        payment_status: 'paid'
      };
    }

    if (!resolvedOrder && telegram_user_id && orderDetails) {
      logger.dev('[ProductStatus] Payment completed but order not found - triggering fallback notification');
      await sendFallbackNotification(String(telegram_user_id), orderDetails, transaction);
    }
  }

  return NextResponse.json({
    success: true,
    invoice: invoice,
    payment_status: paymentStatus,
    is_completed: isCompleted,
    amount: statusData?.amount || transaction.amount,
    fees: statusData?.fee || 0,
    created_at: statusData?.created_at,
    updated_at: statusData?.paid_at,
    qr_link: statusData?.qr_link || null,
    payment_link: statusData?.payment_link || null,
    order_details: orderDetails,
    transaction_id: transaction.id,
    transaction_type: 'product_purchase'
  });
});
