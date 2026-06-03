import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { decrementStockForOrder } from '@/lib/stock';
import { notifyOwnerNewOrder } from '@/lib/notify-owner';
import { sendRefundNotificationEmail } from '@/lib/email';
import { isPaymentCompleted, PaymentStatus } from '@/lib/constants';
import { calculateAndRecordPlatformFee } from '@/lib/payment';
import { stockReservationService } from '@/services/stock';
import { getInternalApiUrl } from '@/lib/url-utils';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SAKURUPIAH_API_KEY = process.env.SAKURUPIAH_API_KEY || '';
const CLAIM_TIMEOUT_MS = 60_000;
const LOOKUP_TTL_MS = 15_000;

type JsonRecord = Record<string, unknown>;

type WebhookPayload = {
  trx_id?: string;
  merchant_ref?: string;
  status?: string;
  status_kode?: string;
  amount?: number;
};

type CustomerBalanceTransaction = {
  id: string;
  reference_type: string | null;
  reference_id: string | null;
  customer_id: string | null;
  amount: number;
  metadata: JsonRecord | null;
};

type OrderRow = {
  id: string;
  store_id: string | null;
  total_amount: number | null;
  payment_status: string | null;
  status: string | null;
  metadata: JsonRecord | null;
  telegram_user_id: string | null;
  user_name: string | null;
  created_at: string;
  order_number: string | null;
  notes: string | null;
};

type CustomerRow = {
  id: string;
  balance: number;
  telegram_id: string;
};

type ProductRow = {
  id: string;
  name: string;
  product_type: string;
};

type OrderItemLite = {
  quantity: number | null;
  product_id: string | null;
  variant_id: string | null;
};

type DeliveryAccount = {
  email: string;
  password: string;
  notes: string | null;
};

type StockProductType = 'physical' | 'digital' | undefined;

type FullOrderEmailRow = {
  total_amount: number;
  stores: unknown;
  order_items: Array<{ product_name: string; quantity: number; price: number }> | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const transactionByRefCache = new Map<string, CacheEntry<CustomerBalanceTransaction[]>>();
const orderByRefCache = new Map<string, CacheEntry<OrderRow | null>>();
const customerByIdCache = new Map<string, CacheEntry<CustomerRow | null>>();
const productByIdCache = new Map<string, CacheEntry<ProductRow | null>>();
const storeNameCache = new Map<string, CacheEntry<string>>();
const variantNoteCache = new Map<string, CacheEntry<string | null>>();

const txRefInFlight = new Map<string, Promise<CustomerBalanceTransaction[]>>();
const orderRefInFlight = new Map<string, Promise<OrderRow | null>>();
const customerInFlight = new Map<string, Promise<CustomerRow | null>>();
const productInFlight = new Map<string, Promise<ProductRow | null>>();
const storeNameInFlight = new Map<string, Promise<string>>();
const variantNoteInFlight = new Map<string, Promise<string | null>>();

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonRecord;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function getCache<T>(cache: Map<string, CacheEntry<T>>, key: string): { hit: boolean; value: T | null } {
  const hit = cache.get(key);
  if (!hit) {
    return { hit: false, value: null };
  }
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return { hit: false, value: null };
  }
  return { hit: true, value: hit.value };
}

function setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function runInFlight<T>(
  inFlight: Map<string, Promise<T>>,
  key: string,
  loader: () => Promise<T>
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) {
    return existing;
  }

  const request = loader();
  inFlight.set(key, request);

  try {
    return await request;
  } finally {
    inFlight.delete(key);
  }
}

function validateWebhookSignature(rawBody: string, signature: string): boolean {
  try {
    const calculatedSignature = crypto.createHmac('sha256', SAKURUPIAH_API_KEY).update(rawBody).digest('hex');
    logger.dev('[Webhook] Validating signature:', {
      received: `${signature.substring(0, 8)}...`,
      calculated: `${calculatedSignature.substring(0, 8)}...`,
      match: calculatedSignature === signature,
    });
    return calculatedSignature === signature;
  } catch (error) {
    logger.error('[Webhook] Signature validation error:', error);
    return false;
  }
}

function parseWebhookPayload(bodyText: string): WebhookPayload | null {
  try {
    return JSON.parse(bodyText) as WebhookPayload;
  } catch {
    return null;
  }
}

async function getTransactionsByMerchantRef(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  merchantRef: string
): Promise<CustomerBalanceTransaction[]> {
  const cached = getCache(transactionByRefCache, merchantRef);
  if (cached.hit) {
    return cached.value || [];
  }

  return runInFlight(txRefInFlight, merchantRef, async () => {
    const { data, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('metadata->>sakurupiah_merchant_ref', merchantRef);

    if (error) {
      throw error;
    }

    const rows = ((data || []) as CustomerBalanceTransaction[]);
    setCache(transactionByRefCache, merchantRef, rows, LOOKUP_TTL_MS);
    return rows;
  });
}

async function getOrderByMerchantRef(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  merchantRef: string
): Promise<OrderRow | null> {
  const cached = getCache(orderByRefCache, merchantRef);
  if (cached.hit) {
    return cached.value;
  }

  return runInFlight(orderRefInFlight, merchantRef, async () => {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('metadata->>sakurupiah_merchant_ref', merchantRef)
      .single();

    if (error || !data) {
      setCache(orderByRefCache, merchantRef, null, LOOKUP_TTL_MS);
      return null;
    }

    const order = data as OrderRow;
    setCache(orderByRefCache, merchantRef, order, LOOKUP_TTL_MS);
    return order;
  });
}

async function getCustomerById(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  customerId: string
): Promise<CustomerRow | null> {
  const cached = getCache(customerByIdCache, customerId);
  if (cached.hit) {
    return cached.value;
  }

  return runInFlight(customerInFlight, customerId, async () => {
    const { data, error } = await supabase
      .from('customers')
      .select('id, balance, telegram_id')
      .eq('id', customerId)
      .single();

    if (error || !data) {
      setCache(customerByIdCache, customerId, null, LOOKUP_TTL_MS);
      return null;
    }

    const customer = data as CustomerRow;
    setCache(customerByIdCache, customerId, customer, LOOKUP_TTL_MS);
    return customer;
  });
}

async function getProductById(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string
): Promise<ProductRow | null> {
  const cached = getCache(productByIdCache, productId);
  if (cached.hit) {
    return cached.value;
  }

  return runInFlight(productInFlight, productId, async () => {
    const { data } = await supabase.from('products').select('*').eq('id', productId).single();
    if (!data) {
      setCache(productByIdCache, productId, null, LOOKUP_TTL_MS);
      return null;
    }

    const product = data as ProductRow;
    setCache(productByIdCache, productId, product, LOOKUP_TTL_MS);
    return product;
  });
}

async function getStoreName(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  storeId: string | null
): Promise<string> {
  if (!storeId) {
    return 'Store';
  }

  const cached = getCache(storeNameCache, storeId);
  if (cached.hit) {
    return cached.value || 'Store';
  }

  return runInFlight(storeNameInFlight, storeId, async () => {
    const { data } = await supabase.from('stores').select('name').eq('id', storeId).single();
    const storeName = typeof data?.name === 'string' && data.name.length > 0 ? data.name : 'Store';
    setCache(storeNameCache, storeId, storeName, LOOKUP_TTL_MS);
    return storeName;
  });
}

async function getVariantNote(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  variantId: string | null
): Promise<string | null> {
  if (!variantId) {
    return null;
  }

  const cached = getCache(variantNoteCache, variantId);
  if (cached.hit) {
    return cached.value;
  }

  return runInFlight(variantNoteInFlight, variantId, async () => {
    const { data } = await supabase
      .from('product_variants')
      .select('metadata')
      .eq('id', variantId)
      .single();

    const metadata = asRecord(data?.metadata);
    const note = asString(metadata.telegram_note);
    setCache(variantNoteCache, variantId, note, LOOKUP_TTL_MS);
    return note;
  });
}

function accountListFromRows(rows: Array<{ email?: string | null; password?: string | null; notes?: string | null }>): DeliveryAccount[] {
  return rows.map((row) => ({
    email: row.email || '',
    password: row.password || '',
    notes: row.notes || null,
  }));
}

function toStockProductType(value: string | null | undefined): StockProductType {
  return value === 'digital' || value === 'physical' ? value : undefined;
}

async function updateOrderMetadata(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  orderId: string,
  fallback: JsonRecord,
  patch: JsonRecord
): Promise<void> {
  const { data: fresh } = await supabase.from('orders').select('metadata').eq('id', orderId).single();
  const currentMeta = asRecord(fresh?.metadata);
  const base = Object.keys(currentMeta).length > 0 ? currentMeta : fallback;

  await supabase
    .from('orders')
    .update({ metadata: { ...base, ...patch } })
    .eq('id', orderId);
}

async function processOrderByMerchantRef(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  order: OrderRow,
  payload: Required<Pick<WebhookPayload, 'trx_id' | 'merchant_ref' | 'status'>>
): Promise<NextResponse> {
  const isPaymentSuccess = isPaymentCompleted(payload.status);
  const isAlreadyProcessedOrder =
    order.payment_status === PaymentStatus.COMPLETED || order.payment_status === PaymentStatus.PAID;

  if (!isPaymentSuccess || isAlreadyProcessedOrder) {
    return NextResponse.json({ success: true, message: 'Webhook received for order', status: payload.status });
  }

  const orderMetadata = asRecord(order.metadata);
  const nowIso = new Date().toISOString();

  const { data: claimed, error: updateError } = await supabase
    .from('orders')
    .update({
      payment_status: 'paid',
      status: 'confirmed',
      updated_at: nowIso,
      metadata: {
        ...orderMetadata,
        payment_status: 'paid',
        completed_at: nowIso,
        sakurupiah_trx_id: payload.trx_id,
        sakurupiah_status: payload.status,
        claimed_by: 'sakurupiah_webhook_direct',
      },
    })
    .eq('id', order.id)
    .eq('payment_status', 'pending')
    .select('id')
    .maybeSingle();

  if (updateError) {
    logger.error('[Webhook] Order update error:', updateError);
    return NextResponse.json({ success: false, error: 'Failed to update order' }, { status: 500 });
  }

  if (!claimed) {
    return NextResponse.json({ success: true, message: 'Order already being processed', order_id: order.id });
  }

  if (order.store_id && order.total_amount) {
    calculateAndRecordPlatformFee(supabase, {
      orderId: order.id,
      storeId: order.store_id,
      orderAmount: order.total_amount,
    }).catch((error: unknown) => logger.error('[Webhook-Sakurupiah] Platform fee error:', error));
  }

  const { data: orderItems } = await supabase
    .from('order_items')
    .select('*, products(*), product_variants(*)')
    .eq('order_id', order.id);

  if (!orderItems || orderItems.length === 0) {
    return NextResponse.json({ success: true, message: 'Order payment processed and delivered', order_id: order.id });
  }

  const orderItem = orderItems[0] as {
    quantity?: number | null;
    variant_id?: string | null;
    products: ProductRow;
    product_variants?: { id?: string | null; name?: string | null } | null;
  };

  const product = orderItem.products;
  const variant = orderItem.product_variants || null;
  const variantId = asString(variant?.id) || asString(orderMetadata.variant_id) || orderItem.variant_id || null;

  const stockResult = await decrementStockForOrder(supabase, {
    productId: product.id,
    variantId,
    qty: orderItem.quantity || 1,
    productType: toStockProductType(product.product_type),
    orderId: order.id,
    path: 'webhook_order',
  });

  if (!stockResult.ok) {
    logger.error('[Webhook] Stock decrement failed:', stockResult.reason);
  }

  const accountDetailsList: DeliveryAccount[] = [];
  if (product.product_type === 'digital') {
    const orderQuantity = orderItem.quantity || 1;

    const { data: existingAccounts, error: existingError } = await supabase
      .from('product_accounts')
      .select('id, email, password, notes')
      .eq('order_id', order.id)
      .eq('status', 'used');

    let allocatedCount = 0;

    if (!existingError && existingAccounts && existingAccounts.length > 0) {
      accountDetailsList.push(...accountListFromRows(existingAccounts));
      allocatedCount = existingAccounts.length;
    } else {
      const reservedAccountIds = asStringArray(orderMetadata.reserved_account_ids);
      let reservationConfirmed = false;

      if (reservedAccountIds.length >= orderQuantity) {
        const result = await stockReservationService.confirmReservation(reservedAccountIds, order.id);
        if (result.success) {
          const { data: confirmedAccounts } = await supabase
            .from('product_accounts')
            .select('id, email, password, notes')
            .in('id', reservedAccountIds)
            .eq('status', 'used');

          if (confirmedAccounts) {
            accountDetailsList.push(...accountListFromRows(confirmedAccounts));
          }

          allocatedCount = confirmedAccounts?.length || reservedAccountIds.length;
          reservationConfirmed = true;
        }
      }

      if (!reservationConfirmed) {
        const { data: allocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
          p_product_id: product.id,
          p_variant_id: variantId || null,
          p_order_id: order.id,
          p_quantity: orderQuantity,
        });

        if (allocateError || !allocatedAccounts || allocatedAccounts.length === 0) {
          await supabase
            .from('orders')
            .update({
              status: 'failed',
              metadata: {
                ...orderMetadata,
                allocation_error: allocateError?.message || 'Insufficient stock',
                allocation_failed_at: new Date().toISOString(),
              },
            })
            .eq('id', order.id);
        } else {
          accountDetailsList.push(...accountListFromRows(allocatedAccounts as Array<{ email?: string; password?: string; notes?: string | null }>));
          allocatedCount = allocatedAccounts.length;
        }
      }
    }

    if (allocatedCount > 0) {
      if (allocatedCount < orderQuantity) {
        await supabase
          .from('orders')
          .update({
            status: 'partial',
            metadata: {
              ...orderMetadata,
              partial_delivery: true,
              requested_quantity: orderQuantity,
              delivered_quantity: allocatedCount,
            },
          })
          .eq('id', order.id);
      } else {
        const fullDeliveryStatus = product.product_type === 'digital' ? 'delivered' : 'confirmed';
        await supabase.from('orders').update({ status: fullDeliveryStatus }).eq('id', order.id);
      }
    }
  }

  const isNotificationAlreadySent = asBoolean(orderMetadata.notification_sent) === true;

  if (order.telegram_user_id && !isNotificationAlreadySent) {
    try {
      const notifResponse = await fetch(getInternalApiUrl('/api/telegram/notify-product-delivery'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegram_user_id: order.telegram_user_id,
          order_id: order.id,
          product_name: product.name,
          quantity: orderItem.quantity || 1,
          total_amount: order.total_amount,
          account_details_list: accountDetailsList,
        }),
      });

      if (notifResponse.ok) {
        await updateOrderMetadata(supabase, order.id, orderMetadata, {
          webhook_processed: true,
          notification_sent: true,
          notification_sent_at: new Date().toISOString(),
          notification_sent_by: 'sakurupiah_webhook',
        });
      }
    } catch (error) {
      logger.error('[Webhook] Notification error:', error);
    }
  }

  const customerEmail = asString(orderMetadata.customer_email);
  const pin = asString(orderMetadata.pin);
  const emailSent = asBoolean(orderMetadata.email_sent) === true;

  if (!order.telegram_user_id && customerEmail && pin && !emailSent) {
    try {
      const { data: fullOrderData } = await supabase
        .from('orders')
        .select(`
          *,
          stores!inner(name, bots!inner(slug)),
          order_items(product_name, quantity, price)
        `)
        .eq('id', order.id)
        .single();

      if (fullOrderData) {
        const fullOrder = fullOrderData as FullOrderEmailRow;
        const { sendOrderPinEmail } = await import('@/lib/email');
        const storeObj = asRecord(fullOrder.stores);
        const botsRaw = storeObj.bots;
        const storeName = asString(storeObj.name) || 'Store';
        let storeSlug: string | null = asString(storeObj.slug);

        if (!storeSlug) {
          if (Array.isArray(botsRaw) && botsRaw.length > 0) {
            const firstBot = asRecord(botsRaw[0]);
            storeSlug = asString(firstBot.slug);
          } else {
            const botObj = asRecord(botsRaw);
            storeSlug = asString(botObj.slug);
          }
        }

        await sendOrderPinEmail({
          to: customerEmail,
          storeName,
          orderNumber: asString(orderMetadata.order_number) || `ORD-${order.id.slice(0, 8)}`,
          pin,
          orderLink: getInternalApiUrl(`/store/${storeSlug || ''}/invoice/${order.id}`),
          items: (fullOrder.order_items || []).map((item) => ({
            name: item.product_name,
            quantity: item.quantity,
            price: item.price,
          })),
          subtotal: (typeof orderMetadata.subtotal === 'number' ? orderMetadata.subtotal : fullOrder.total_amount),
          fee: (typeof orderMetadata.payment_fee === 'number' ? orderMetadata.payment_fee : 0),
          total: fullOrder.total_amount,
        });

        await updateOrderMetadata(supabase, order.id, orderMetadata, {
          email_sent: true,
          email_sent_at: new Date().toISOString(),
        });
      }
    } catch (emailError) {
      logger.error('[Webhook] Email sending error:', emailError);
    }
  }

  try {
    await notifyOwnerNewOrder({
      order_id: order.id,
      customer_telegram_id: 'Web Checkout',
      customer_name:
        asString(orderMetadata.customer_name) ||
        order.user_name ||
        asString(orderMetadata.customer_email) ||
        'Web Customer',
      product_name: product.name,
      variant_name: asString(variant?.name) || null,
      quantity: orderItem.quantity || 1,
      payment_method: 'QRIS (SakuRupiah)',
      total_amount: order.total_amount || 0,
      order_status: 'paid',
      created_at: order.created_at,
    });
  } catch (notifyError) {
    logger.error('[Webhook] Owner notification error:', notifyError);
  }

  return NextResponse.json({
    success: true,
    message: 'Order payment processed and delivered',
    order_id: order.id,
  });
}

async function handleProductOrderPayment(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: CustomerBalanceTransaction,
  payload: Required<Pick<WebhookPayload, 'trx_id' | 'merchant_ref' | 'status'>>,
  customer: CustomerRow
): Promise<NextResponse> {
  const { data: orderData, error: orderError } = await supabase
    .from('orders')
    .select('*')
    .eq('id', transaction.reference_id)
    .single();

  if (orderError || !orderData) {
    logger.error('[Webhook] Order not found:', orderError);
    return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
  }

  const order = orderData as OrderRow;
  const orderMetadata = asRecord(order.metadata);
  const productId = asString(orderMetadata.product_id);
  const product = productId ? await getProductById(supabase, productId) : null;

  const nowIso = new Date().toISOString();
  const { data: txClaimed, error: orderUpdateError } = await supabase
    .from('orders')
    .update({
      payment_status: 'paid',
      status: 'confirmed',
      updated_at: nowIso,
      metadata: {
        ...orderMetadata,
        payment_status: 'paid',
        completed_at: nowIso,
        sakurupiah_trx_id: payload.trx_id,
        sakurupiah_status: payload.status,
        claimed_by: 'sakurupiah_webhook_tx',
      },
    })
    .eq('id', order.id)
    .eq('payment_status', 'pending')
    .select('id')
    .maybeSingle();

  if (orderUpdateError) {
    logger.error('[Webhook] Order update error:', orderUpdateError);
    return NextResponse.json({ success: false, error: 'Failed to update order' }, { status: 500 });
  }

  if (!txClaimed) {
    return NextResponse.json({ success: true, message: 'Order already being processed', order_id: order.id });
  }

  const storeName = await getStoreName(supabase, order.store_id);

  if (order.store_id && (order.total_amount || transaction.amount)) {
    calculateAndRecordPlatformFee(supabase, {
      orderId: order.id,
      storeId: order.store_id,
      orderAmount: order.total_amount || transaction.amount,
    }).catch((error: unknown) => logger.error('[Webhook-Sakurupiah-TX] Platform fee error:', error));
  }

  const variantId = asString(orderMetadata.variant_id) || asString(asRecord(transaction.metadata).variant_id);

  const { data: orderItemsForQty } = await supabase
    .from('order_items')
    .select('quantity, product_id, variant_id')
    .eq('order_id', order.id);

  const qtyRow = ((orderItemsForQty || []) as OrderItemLite[])[0];
  const quantityFromMetadata = typeof orderMetadata.quantity === 'number' ? orderMetadata.quantity : 1;
  const orderQuantity = qtyRow?.quantity || quantityFromMetadata || 1;

  if (product) {
    const stockResult = await decrementStockForOrder(supabase, {
      productId: product.id,
      variantId,
      qty: orderQuantity,
      productType: toStockProductType(product.product_type),
      orderId: order.id,
      path: 'webhook',
    });

    if (!stockResult.ok) {
      logger.error('[Webhook] Stock decrement failed:', stockResult.reason);
    }

    if (product.product_type === 'digital') {
      const { data: existingAccounts, error: existingError } = await supabase
        .from('product_accounts')
        .select('id, email, password, notes')
        .eq('order_id', order.id)
        .eq('status', 'used');

      let allocatedCount = 0;

      if (!existingError && existingAccounts && existingAccounts.length > 0) {
        allocatedCount = existingAccounts.length;
      } else {
        const reservedAccountIds = asStringArray(orderMetadata.reserved_account_ids);
        let reservationConfirmed = false;

        if (reservedAccountIds.length >= orderQuantity) {
          const result = await stockReservationService.confirmReservation(reservedAccountIds, order.id);
          if (result.success) {
            const { data: confirmedAccounts } = await supabase
              .from('product_accounts')
              .select('id')
              .in('id', reservedAccountIds)
              .eq('status', 'used');

            allocatedCount = confirmedAccounts?.length || reservedAccountIds.length;
            reservationConfirmed = true;
          }
        }

        if (!reservationConfirmed) {
          const { data: newAllocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
            p_product_id: product.id,
            p_variant_id: variantId || null,
            p_order_id: order.id,
            p_quantity: orderQuantity,
          });

          if (allocateError) {
            await supabase
              .from('orders')
              .update({
                status: 'failed',
                metadata: {
                  ...orderMetadata,
                  allocation_error: allocateError.message,
                  allocation_failed_at: new Date().toISOString(),
                },
              })
              .eq('id', order.id);

            const customerEmailForRefund = asString(orderMetadata.customer_email);
            if (customerEmailForRefund) {
              try {
                await sendRefundNotificationEmail({
                  to: customerEmailForRefund,
                  storeName,
                  orderNumber: order.order_number || order.id.substring(0, 8),
                  reason: 'allocation_failed',
                  refundAmount: order.total_amount || 0,
                  originalAmount: order.total_amount || 0,
                });
              } catch (emailError) {
                logger.error('[Webhook-Sakurupiah-TX] Failed to send refund email:', emailError);
              }
            }

            return NextResponse.json(
              { success: false, error: 'Account allocation failed - insufficient stock', order_id: order.id },
              { status: 500 }
            );
          }

          allocatedCount = newAllocatedAccounts?.length || 0;
        }
      }

      if (allocatedCount === 0) {
        await supabase
          .from('orders')
          .update({
            status: 'failed',
            metadata: {
              ...orderMetadata,
              insufficient_stock: true,
              requested_quantity: orderQuantity,
              delivered_quantity: 0,
            },
          })
          .eq('id', order.id);

        const customerEmail = asString(orderMetadata.customer_email);
        if (customerEmail) {
          try {
            await sendRefundNotificationEmail({
              to: customerEmail,
              storeName,
              orderNumber: order.order_number || order.id.substring(0, 8),
              reason: 'insufficient_stock',
              refundAmount: order.total_amount || 0,
              originalAmount: order.total_amount || 0,
              requestedQuantity: orderQuantity,
              deliveredQuantity: 0,
            });
          } catch (emailError) {
            logger.error('[Webhook] Failed to send refund email:', emailError);
          }
        }

        return NextResponse.json({ success: false, error: 'Insufficient stock', order_id: order.id }, { status: 500 });
      }

      if (allocatedCount < orderQuantity) {
        const pricePerItem = (order.total_amount || 0) / orderQuantity;
        const refundAmount = pricePerItem * (orderQuantity - allocatedCount);

        await supabase
          .from('orders')
          .update({
            status: 'partial',
            metadata: {
              ...orderMetadata,
              partial_delivery: true,
              requested_quantity: orderQuantity,
              delivered_quantity: allocatedCount,
              partial_refund_amount: refundAmount,
            },
          })
          .eq('id', order.id);

        const customerEmail = asString(orderMetadata.customer_email);
        if (customerEmail) {
          try {
            await sendRefundNotificationEmail({
              to: customerEmail,
              storeName,
              orderNumber: order.order_number || order.id.substring(0, 8),
              reason: 'partial_delivery',
              refundAmount,
              originalAmount: order.total_amount || 0,
              requestedQuantity: orderQuantity,
              deliveredQuantity: allocatedCount,
            });
          } catch (emailError) {
            logger.error('[Webhook] Failed to send partial refund email:', emailError);
          }
        }
      } else {
        const fullDeliveryStatus = product.product_type === 'digital' ? 'delivered' : 'confirmed';
        await supabase.from('orders').update({ status: fullDeliveryStatus }).eq('id', order.id);
      }
    }
  }

  const accountDetailsList: DeliveryAccount[] = [];
  if (product?.product_type === 'digital') {
    const { data: assignedAccounts } = await supabase
      .from('product_accounts')
      .select('email, password, notes')
      .eq('order_id', order.id)
      .eq('status', 'used');

    if (assignedAccounts && assignedAccounts.length > 0) {
      accountDetailsList.push(...accountListFromRows(assignedAccounts));
    }
  }

  const variantNotes = await getVariantNote(supabase, variantId || null);
  const { data: freshOrder } = await supabase.from('orders').select('metadata').eq('id', order.id).single();
  const freshOrderMeta = asRecord(freshOrder?.metadata);

  if (asBoolean(freshOrderMeta.notification_sent) !== true) {
    try {
      const notificationResponse = await fetch(getInternalApiUrl('/api/telegram/notify-product-delivery'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegram_user_id: customer.telegram_id,
          order_id: order.id,
          product_id: product?.id,
          variant_id: variantId || null,
          product_name: product?.name,
          quantity: orderQuantity,
          total_amount: transaction.amount,
          user_name: order.user_name,
          notes: order.notes,
          account_details_list: accountDetailsList,
          variant_notes: variantNotes,
        }),
      });

      if (notificationResponse.ok) {
        await updateOrderMetadata(supabase, order.id, orderMetadata, {
          webhook_processed: true,
          notification_sent: true,
          notification_sent_at: new Date().toISOString(),
          notification_sent_by: 'sakurupiah_webhook',
        });
      }
    } catch (notificationError) {
      logger.error('[Webhook] Notification error:', notificationError);
    }
  }

  try {
    await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: {
          ...asRecord(transaction.metadata),
          payment_status: 'completed',
          webhook_processed_at: new Date().toISOString(),
        },
      })
      .eq('id', transaction.id);
  } catch (error) {
    logger.warn('[Webhook] Failed to update transaction metadata:', error);
  }

  return NextResponse.json({
    success: true,
    message: 'Product order processed successfully',
    trx_id: payload.trx_id,
    merchant_ref: payload.merchant_ref,
    order_id: order.id,
    product_name: product?.name || 'Unknown Product',
    quantity: orderQuantity,
    amount: transaction.amount,
  });
}

async function claimTopUpTransaction(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: CustomerBalanceTransaction
): Promise<{ claimed: boolean; isExpiredClaim: boolean; error: unknown | null }> {
  const metadata = asRecord(transaction.metadata);
  const existingClaimAt = asString(metadata.processing_claimed_at);
  const paymentStatus = asString(metadata.payment_status);

  const isExpiredClaim =
    !!existingClaimAt && Date.now() - new Date(existingClaimAt).getTime() > CLAIM_TIMEOUT_MS && paymentStatus !== 'completed';

  if (isExpiredClaim) {
    const result = await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: {
          ...metadata,
          processing_claimed_by: 'sakurupiah_webhook',
          processing_claimed_at: new Date().toISOString(),
          previous_claim_expired: true,
        },
      })
      .eq('id', transaction.id)
      .select('id')
      .maybeSingle();

    return {
      claimed: Boolean(result.data),
      isExpiredClaim: true,
      error: result.error,
    };
  }

  const result = await supabase
    .from('customer_balance_transactions')
    .update({
      metadata: {
        ...metadata,
        processing_claimed_by: 'sakurupiah_webhook',
        processing_claimed_at: new Date().toISOString(),
      },
    })
    .eq('id', transaction.id)
    .is('metadata->>processing_claimed_by', null)
    .select('id')
    .maybeSingle();

  return {
    claimed: Boolean(result.data),
    isExpiredClaim: false,
    error: result.error,
  };
}

async function handleTopupPayment(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: CustomerBalanceTransaction,
  payload: Required<Pick<WebhookPayload, 'trx_id' | 'merchant_ref' | 'status'>>,
  body: WebhookPayload,
  customer: CustomerRow
): Promise<NextResponse> {
  const claim = await claimTopUpTransaction(supabase, transaction);

  if (claim.error) {
    logger.warn('[Webhook] Claim error (non-fatal):', claim.error);
  }

  if (!claim.claimed && !claim.isExpiredClaim) {
    return NextResponse.json({
      success: true,
      message: 'Payment already being processed by another process',
      trx_id: payload.trx_id,
    });
  }

  const { data: rpcData, error: rpcError } = await supabase
    .rpc('process_topup_payment', {
      p_transaction_id: transaction.id,
      p_customer_id: customer.id,
      p_amount: transaction.amount,
    })
    .single();

  if (rpcError || !rpcData) {
    logger.error('[Webhook] RPC error:', rpcError);
    return NextResponse.json({ success: false, error: 'Failed to process topup payment' }, { status: 500 });
  }

  const rpcResult = rpcData as {
    success: boolean;
    already_processed: boolean;
    new_balance: number;
    balance_before: number;
  };

  if (rpcResult.already_processed) {
    return NextResponse.json({
      success: true,
      message: 'Payment already processed',
      trx_id: payload.trx_id,
    });
  }

  if (!rpcResult.success) {
    return NextResponse.json({ success: false, error: 'Payment processing failed' }, { status: 500 });
  }

  const { data: freshTxn } = await supabase
    .from('customer_balance_transactions')
    .select('metadata')
    .eq('id', transaction.id)
    .single();

  await supabase
    .from('customer_balance_transactions')
    .update({
      metadata: {
        ...asRecord(freshTxn?.metadata),
        webhook_data: body,
        sakurupiah_trx_id: payload.trx_id,
        sakurupiah_status: payload.status,
        notification_sent: false,
      },
    })
    .eq('id', transaction.id);

  try {
    const notificationResponse = await fetch(getInternalApiUrl('/api/telegram/notify-topup-success'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telegram_user_id: customer.telegram_id,
        customer_id: customer.id,
        amount: transaction.amount,
        new_balance: rpcResult.new_balance,
        transaction_id: transaction.id,
      }),
    });

    if (notificationResponse.ok) {
      const { data: latestTxnForNotif } = await supabase
        .from('customer_balance_transactions')
        .select('metadata')
        .eq('id', transaction.id)
        .single();

      await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...asRecord(latestTxnForNotif?.metadata),
            notification_sent: true,
            notification_sent_at: new Date().toISOString(),
          },
        })
        .eq('id', transaction.id);
    }
  } catch (error) {
    logger.error('[Webhook] Failed to send top-up notification:', error);
  }

  return NextResponse.json({
    success: true,
    message: 'Payment processed successfully',
    trx_id: payload.trx_id,
    merchant_ref: payload.merchant_ref,
    amount: transaction.amount,
    new_balance: rpcResult.new_balance,
  });
}

async function handleSubscriptionPayment(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: CustomerBalanceTransaction,
  payload: Required<Pick<WebhookPayload, 'trx_id' | 'merchant_ref' | 'status'>>
): Promise<NextResponse> {
  const metadata = asRecord(transaction.metadata);
  const userId = asString(metadata.user_id);
  const planSlug = asString(metadata.plan_slug);

  if (!userId || !planSlug) {
    return NextResponse.json({ success: false, error: 'Invalid subscription payment data' }, { status: 400 });
  }

  try {
    const activateResponse = await fetch(getInternalApiUrl('/api/subscription/activate-payment'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'SakurupiahWebhook/1.0',
      },
      body: JSON.stringify({
        userId,
        planSlug,
        transactionId: transaction.id,
        merchant_ref: payload.merchant_ref,
        trx_id: payload.trx_id,
        amount: transaction.amount,
      }),
    });

    if (!activateResponse.ok) {
      return NextResponse.json({ success: false, error: 'Failed to activate subscription' }, { status: 500 });
    }

    const activationData = await activateResponse.json() as { subscription_id?: string };

    const { error: transactionUpdateError } = await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: {
          ...metadata,
          payment_status: 'paid',
          processed_at: new Date().toISOString(),
          subscription_activated: true,
          sakurupiah_trx_id: payload.trx_id,
          sakurupiah_status: payload.status,
        },
      })
      .eq('id', transaction.id);

    if (transactionUpdateError) {
      logger.error('[Webhook] Transaction update error:', transactionUpdateError);
    }

    return NextResponse.json({
      success: true,
      message: 'Subscription payment processed successfully',
      trx_id: payload.trx_id,
      merchant_ref: payload.merchant_ref,
      amount: transaction.amount,
      plan: planSlug,
      subscription_id: activationData.subscription_id,
    });
  } catch (error) {
    logger.error('[Webhook] Subscription activation error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process subscription payment' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const bodyText = await request.text();
    const signature = request.headers.get('X-Callback-Signature');
    const event = request.headers.get('X-Callback-Event');

    if (!signature || !validateWebhookSignature(bodyText, signature)) {
      return NextResponse.json({ success: false, error: 'Invalid signature' }, { status: 401 });
    }

    const body = parseWebhookPayload(bodyText);
    if (!body) {
      return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
    }

    if (event !== 'payment_status') {
      return NextResponse.json({ success: false, error: 'Unsupported webhook event' }, { status: 400 });
    }

    if (!body.merchant_ref || !body.status) {
      return NextResponse.json({ success: false, error: 'Invalid webhook data' }, { status: 400 });
    }

    const payload: Required<Pick<WebhookPayload, 'trx_id' | 'merchant_ref' | 'status'>> = {
      trx_id: body.trx_id || '',
      merchant_ref: body.merchant_ref,
      status: body.status,
    };

    const supabase = createServiceRoleSupabase();

    const transactions = await getTransactionsByMerchantRef(supabase, payload.merchant_ref);

    if (transactions.length === 0) {
      const order = await getOrderByMerchantRef(supabase, payload.merchant_ref);
      if (!order) {
        return NextResponse.json({ success: false, error: 'Transaction or order not found' }, { status: 404 });
      }
      return processOrderByMerchantRef(supabase, order, payload);
    }

    const transaction = transactions[0];
    const transactionMetadata = asRecord(transaction.metadata);

    const isPaymentSuccess = isPaymentCompleted(payload.status);
    const isAlreadyProcessed = isPaymentCompleted(asString(transactionMetadata.payment_status) || '');

    if (!isPaymentSuccess || isAlreadyProcessed) {
      return NextResponse.json({ success: true, message: 'Webhook received', status: payload.status });
    }

    const isProductOrder =
      transaction.reference_type === 'order' &&
      (asString(transactionMetadata.transaction_type) === 'product_purchase' ||
        asString(transactionMetadata.transaction_type) === 'product_order');
    const isBalanceTopUp =
      transaction.reference_type === 'top_up' && asBoolean(transactionMetadata.is_subscription) !== true;
    const isSubscriptionPayment =
      transaction.reference_type === 'top_up' && asBoolean(transactionMetadata.is_subscription) === true;

    let customer: CustomerRow | null = null;
    if (isProductOrder || isBalanceTopUp) {
      if (!transaction.customer_id) {
        return NextResponse.json(
          { success: false, error: 'Invalid transaction: missing customer_id' },
          { status: 400 }
        );
      }

      customer = await getCustomerById(supabase, transaction.customer_id);
      if (!customer) {
        return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
      }
    }

    if (isProductOrder && customer) {
      return handleProductOrderPayment(supabase, transaction, payload, customer);
    }

    if (isBalanceTopUp && customer) {
      return handleTopupPayment(supabase, transaction, payload, body, customer);
    }

    if (isSubscriptionPayment) {
      return handleSubscriptionPayment(supabase, transaction, payload);
    }

    return NextResponse.json({ success: true, message: 'Webhook received', status: payload.status });
  } catch (error) {
    logger.error('[Webhook] Sakurupiah webhook error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(_request: NextRequest) {
  return NextResponse.json({
    message: 'Sakurupiah webhook endpoint',
    status: 'active',
  });
}
