import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { validateSekalipayWebhook, calculateAndRecordPlatformFee } from '@/lib/payment';
import { decrementStockForOrder } from '@/lib/stock';
import { notifyOwnerNewOrder } from '@/lib/notify-owner';
import { sendRefundNotificationEmail } from '@/lib/email';
import { isPaymentCompleted, PaymentStatus } from '@/lib/constants';
import { stockReservationService } from '@/services/stock';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type SekalipayWebhookPayload = {
  merchant_ref_id?: string;
  ref_id?: string;
  invoice?: string;
  status?: string;
  amount?: number;
  signature?: string;
  [key: string]: unknown;
};

type UsedAccount = {
  id: string;
  email: string | null;
  password: string | null;
  notes: string | null;
};

const toObject = (value: unknown): JsonObject => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
};

const toStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
};

const getProductType = (value: unknown): 'physical' | 'digital' => {
  if (Array.isArray(value)) {
    const first = toObject(value[0]);
    return first.product_type === 'digital' ? 'digital' : 'physical';
  }
  const single = toObject(value);
  return single.product_type === 'digital' ? 'digital' : 'physical';
};

const toNumber = (value: unknown, fallback: number): number => {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

const nowIso = (): string => new Date().toISOString();


export async function POST(request: NextRequest) {
  try {
    const bodyText = await request.text();

    const receivedSignature = request.headers.get('X-Signature') || request.headers.get('x-signature');

    logger.dev('[Webhook-Sekalipay] Payment notification received');

    let body: SekalipayWebhookPayload;
    try {
      body = JSON.parse(bodyText) as SekalipayWebhookPayload;
    } catch (_error) {
      logger.error('[Webhook-Sekalipay] Invalid JSON payload');
      return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
    }

    logger.dev('[Webhook-Sekalipay] Payload:', {
      invoice: body.invoice,
      merchant_ref_id: body.merchant_ref_id,
      status: body.status
    });

    const effectiveSignature = receivedSignature || body?.signature || '';

    if (!validateSekalipayWebhook(bodyText, effectiveSignature)) {
      logger.error('[Webhook-Sekalipay] Invalid webhook signature');
      return NextResponse.json({ success: false, error: 'Invalid signature' }, { status: 401 });
    }

    logger.dev('[Webhook-Sekalipay] Signature validation passed');

    const supabase = createServiceRoleSupabase();
    const orderMetadataCache = new Map<string, JsonObject>();
    const orderStatusCache = new Map<string, string | null>();
    const usedAccountsCache = new Map<string, UsedAccount[]>();
    const orderItemsCache = new Map<string, unknown[]>();
    const transactionMetadataCache = new Map<string, JsonObject>();

    const getOrderSnapshot = async (orderId: string, forceRefresh = false): Promise<{ metadata: JsonObject; status: string | null }> => {
      if (!forceRefresh && orderMetadataCache.has(orderId)) {
        return {
          metadata: orderMetadataCache.get(orderId) || {},
          status: orderStatusCache.get(orderId) ?? null
        };
      }

      const { data } = await supabase.from('orders').select('metadata, status').eq('id', orderId).single();
      const metadata = toObject(data?.metadata);
      const status = typeof data?.status === 'string' ? data.status : null;

      orderMetadataCache.set(orderId, metadata);
      orderStatusCache.set(orderId, status);

      return { metadata, status };
    };

    const setOrderMetadataCache = (orderId: string, metadata: JsonObject): void => {
      orderMetadataCache.set(orderId, metadata);
    };

    const getUsedAccounts = async (orderId: string, forceRefresh = false): Promise<UsedAccount[]> => {
      if (!forceRefresh && usedAccountsCache.has(orderId)) {
        return usedAccountsCache.get(orderId) || [];
      }

      const { data } = await supabase
        .from('product_accounts')
        .select('id, email, password, notes')
        .eq('order_id', orderId)
        .eq('status', 'used');

      const accounts = (data || []).map((row) => ({
        id: String(row.id),
        email: typeof row.email === 'string' ? row.email : null,
        password: typeof row.password === 'string' ? row.password : null,
        notes: typeof row.notes === 'string' ? row.notes : null
      }));

      usedAccountsCache.set(orderId, accounts);
      return accounts;
    };

    const invalidateUsedAccounts = (orderId: string): void => {
      usedAccountsCache.delete(orderId);
    };

    const getOrderItemsByKey = async (orderId: string, selectClause: string, forceRefresh = false): Promise<unknown[]> => {
      const cacheKey = `${orderId}:${selectClause}`;
      if (!forceRefresh && orderItemsCache.has(cacheKey)) {
        return orderItemsCache.get(cacheKey) || [];
      }

      const { data } = await supabase.from('order_items').select(selectClause).eq('order_id', orderId);
      const items = (data || []) as unknown[];
      orderItemsCache.set(cacheKey, items);
      return items;
    };

    const getTransactionMetadata = async (transactionId: string, forceRefresh = false): Promise<JsonObject> => {
      if (!forceRefresh && transactionMetadataCache.has(transactionId)) {
        return transactionMetadataCache.get(transactionId) || {};
      }

      const { data } = await supabase
        .from('customer_balance_transactions')
        .select('metadata')
        .eq('id', transactionId)
        .single();

      const metadata = toObject(data?.metadata);
      transactionMetadataCache.set(transactionId, metadata);
      return metadata;
    };

    const setTransactionMetadataCache = (transactionId: string, metadata: JsonObject): void => {
      transactionMetadataCache.set(transactionId, metadata);
    };

    const { merchant_ref_id, invoice, status, amount: _amount, ref_id } = body;
    const finalRefId = merchant_ref_id || ref_id;

    logger.dev('[Webhook-Sekalipay] Processing payment:', {
      invoice,
      merchant_ref_id: finalRefId,
      status
    });

    const { data: transactions, error: transactionError } = await supabase.from('customer_balance_transactions').select('*').or(`metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${finalRefId}`);

    if (transactionError) {
      logger.error(' [Webhook] Database error:', transactionError);
      return NextResponse.json({ success: false, error: 'Database error' }, { status: 500 });
    }

    if (!transactions || transactions.length === 0) {
      logger.dev('[Webhook] Not found in balance transactions, trying orders table...');


      const { data: orders, error: ordersError } = await supabase.from('orders').select('*').or(`metadata->>invoice.eq.${invoice},metadata->>gateway_ref_id.eq.${finalRefId},metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${finalRefId}`);

      if (ordersError) {
        logger.error(' [Webhook] Orders database error:', ordersError);
        return NextResponse.json({ success: false, error: 'Database error' }, { status: 500 });
      }

      if (orders && orders.length > 0) {
        const order = orders[0];
        logger.dev('[Webhook] Found web checkout order:', order.id);

        const isPaymentSuccess = isPaymentCompleted(status || '');
        const isAlreadyProcessed = order.payment_status === PaymentStatus.PAID || order.payment_status === PaymentStatus.COMPLETED;

        if (isPaymentSuccess && !isAlreadyProcessed) {
          logger.dev('[Webhook] Processing web checkout order:', order.id);


          const { data: webClaimed, error: updateError } = await supabase
            .from('orders')
            .update({
              payment_status: 'paid',
              status: 'confirmed',
              updated_at: new Date().toISOString(),
              metadata: {
                ...order.metadata,
                payment_completed_at: new Date().toISOString(),
                claimed_by: 'sekalipay_webhook_web'
              }
            })
            .eq('id', order.id)
            .eq('payment_status', 'pending')
            .select('id')
            .maybeSingle();

          if (updateError) {
            logger.error('[Webhook] Order update error:', updateError);
          }

          if (!webClaimed) {
            logger.dev(' [Webhook-Sekalipay] Web order already claimed, skipping:', order.id);
            return NextResponse.json({ status: 'success', message: 'Order already being processed', order_id: order.id });
          }

          logger.dev(' [Webhook-Sekalipay] Web order claim acquired:', order.id);

          let allItemsDelivered = true;
          let hasDigitalItems = false;
          let totalAllocated = 0;
          let totalRequested = 0;

          try {
            const orderItemsForAllocation = await getOrderItemsByKey(
              order.id,
              `
                id,
                product_id,
                variant_id,
                quantity,
                products!inner(id, product_type)
              `,
              true
            );

            logger.dev('[Webhook] Checking digital products for allocation:', orderItemsForAllocation?.length || 0);

            if (orderItemsForAllocation && orderItemsForAllocation.length > 0) {
              const orderMeta = toObject(order.metadata);
              const reservedAccountIds = toStringArray(orderMeta.reserved_account_ids);

              for (const item of orderItemsForAllocation) {
                const itemRow = toObject(item);
                const productType = getProductType(itemRow.products);
                const itemQty = toNumber(itemRow.quantity, 1);
                const productId = String(itemRow.product_id || '');
                const variantId = typeof itemRow.variant_id === 'string' ? itemRow.variant_id : null;

                const stockResult = await decrementStockForOrder(supabase, {
                  productId,
                  variantId,
                  qty: itemQty,
                  productType,
                  orderId: order.id,
                  path: 'sekalipay_webhook_web'
                });

                if (!stockResult.ok) {
                  logger.error('[Webhook-WebCheckout] Stock decrement failed:', stockResult.reason);
                } else {
                  logger.dev('[Webhook-WebCheckout] Stock decremented for product:', productId);
                }

                if (productType === 'digital') {
                  hasDigitalItems = true;
                  totalRequested += itemQty;

                  const existingAccounts = await getUsedAccounts(order.id);

                  if (existingAccounts.length >= itemQty) {
                    logger.dev(` [Webhook-WebCheckout] Accounts already allocated for order ${order.id}: ${existingAccounts.length} accounts (IDEMPOTENT - skipping allocation)`);
                    totalAllocated += existingAccounts.length;
                    continue;
                  }

                  logger.dev('[Webhook-WebCheckout] Allocating accounts for digital product:', {
                    product_id: productId,
                    variant_id: variantId,
                    quantity: itemQty,
                    reserved_account_ids_count: reservedAccountIds.length
                  });

                  if (reservedAccountIds.length >= itemQty) {
                    logger.dev(`[Webhook-WebCheckout] Using pre-reserved accounts for order ${order.id}`);
                    const result = await stockReservationService.confirmReservation(reservedAccountIds, order.id);

                    if (result.success) {
                      invalidateUsedAccounts(order.id);
                      const refreshedAccounts = await getUsedAccounts(order.id, true);
                      const confirmedCount = refreshedAccounts.length || reservedAccountIds.length;
                      logger.dev(` [Webhook-WebCheckout] Confirmed ${confirmedCount} reserved accounts for order ${order.id}`);
                      totalAllocated += confirmedCount;
                      continue;
                    } else {
                      logger.warn(` [Webhook-WebCheckout] Failed to confirm reserved accounts, falling back to RPC:`, result.error);
                    }
                  }

                  const { data: allocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
                    p_product_id: productId,
                    p_variant_id: variantId,
                    p_order_id: order.id,
                    p_quantity: itemQty
                  });

                  if (allocateError) {
                    logger.error(' [Webhook-WebCheckout] Account allocation error:', allocateError);
                    allItemsDelivered = false;
                  } else if (!allocatedAccounts || allocatedAccounts.length === 0) {
                    logger.warn(' [Webhook-WebCheckout] No available accounts for product:', productId);
                    allItemsDelivered = false;
                  } else {
                    invalidateUsedAccounts(order.id);
                    totalAllocated += allocatedAccounts.length;
                    if (allocatedAccounts.length < itemQty) {
                      allItemsDelivered = false;
                    }
                    logger.dev('[Webhook-WebCheckout] Assigned', allocatedAccounts.length, 'accounts to web checkout order');
                  }
                }
              }
            }
          } catch (allocationError) {
            logger.error(' [Webhook] Account allocation error:', allocationError);
            allItemsDelivered = false;
          }


          if (hasDigitalItems) {
            if (totalAllocated === 0 && totalRequested > 0) {

              await supabase.from('orders').update({
                status: 'failed',
                metadata: {
                  ...order.metadata,
                  allocation_error: 'No accounts available',
                  allocation_failed_at: new Date().toISOString()
                }
              }).eq('id', order.id);


              const customerEmail = order.metadata?.customer_email;
              if (customerEmail) {
                try {
                  await sendRefundNotificationEmail({
                    to: customerEmail,
                    storeName: 'Store',
                    orderNumber: order.metadata?.order_number || `ORD-${order.id.slice(0, 8)}`,
                    reason: 'allocation_failed',
                    refundAmount: order.total_amount || 0,
                    originalAmount: order.total_amount || 0
                  });
                  logger.dev('[Webhook-WebCheckout] Refund notification sent for allocation failure');
                } catch (emailErr) {
                  logger.error('[Webhook-WebCheckout] Failed to send refund email:', emailErr);
                }
              }
            } else if (!allItemsDelivered && totalAllocated > 0) {

              const pricePerItem = (order.total_amount || 0) / totalRequested;
              const refundAmount = pricePerItem * (totalRequested - totalAllocated);

              await supabase.from('orders').update({
                status: 'partial',
                metadata: {
                  ...order.metadata,
                  partial_delivery: true,
                  requested_quantity: totalRequested,
                  delivered_quantity: totalAllocated,
                  partial_refund_amount: refundAmount
                }
              }).eq('id', order.id);


              const customerEmail = order.metadata?.customer_email;
              if (customerEmail) {
                try {
                  await sendRefundNotificationEmail({
                    to: customerEmail,
                    storeName: 'Store',
                    orderNumber: order.metadata?.order_number || `ORD-${order.id.slice(0, 8)}`,
                    reason: 'partial_delivery',
                    refundAmount: refundAmount,
                    originalAmount: order.total_amount || 0,
                    requestedQuantity: totalRequested,
                    deliveredQuantity: totalAllocated
                  });
                  logger.dev('[Webhook-WebCheckout] Partial refund notification sent');
                } catch (emailErr) {
                  logger.error('[Webhook-WebCheckout] Failed to send partial refund email:', emailErr);
                }
              }

              logger.warn(`[Webhook-WebCheckout] Partial delivery: ${totalAllocated}/${totalRequested} accounts`);
            }
          }

          const freshOrderForEmail = await getOrderSnapshot(order.id, true);
          const freshMetadata = freshOrderForEmail.metadata;

          if (freshMetadata?.customer_email && freshMetadata?.pin && !freshMetadata?.email_sent) {
            try {
              const claimedEmailMetadata = {
                ...freshMetadata,
                email_sent: 'sending',
                email_claim_at: nowIso()
              };

              const { error: claimError } = await supabase
                .from('orders')
                .update({
                  metadata: claimedEmailMetadata
                })
                .eq('id', order.id);

              setOrderMetadataCache(order.id, claimedEmailMetadata);

              if (claimError) {
                logger.warn('[Webhook] Email claim update failed:', claimError);
              }

              {
                const { data: fullOrder } = await supabase
                  .from('orders')
                  .select(
                    `
                    *,
                    stores!inner(name, bots!inner(slug)),
                    order_items(product_name, quantity, price)
                  `
                  )
                  .eq('id', order.id)
                  .single();

                if (fullOrder) {
                  const { sendOrderPinEmail } = await import('@/lib/email');
                  const store = toObject(fullOrder.stores);
                  const bots = store.bots;
                  const firstBot = Array.isArray(bots) ? toObject(bots[0]) : toObject(bots);
                  const storeSlug =
                    (typeof firstBot.slug === 'string' ? firstBot.slug : undefined) ||
                    (typeof store.slug === 'string' ? store.slug : undefined);

                  const orderItems = Array.isArray(fullOrder.order_items)
                    ? fullOrder.order_items.map((entry: unknown) => toObject(entry))
                    : [];

                  await sendOrderPinEmail({
                    to: String(freshMetadata.customer_email),
                    storeName: typeof store.name === 'string' ? store.name : 'Store',
                    orderNumber: String(freshMetadata.order_number || `ORD-${order.id.slice(0, 8)}`),
                    pin: String(freshMetadata.pin),
                    orderLink: getInternalApiUrl(`/store/${storeSlug}/invoice/${order.id}`),
                    items: orderItems.map((entry: JsonObject) => ({
                      name: String(entry.product_name || ''),
                      quantity: toNumber(entry.quantity, 0),
                      price: toNumber(entry.price, 0)
                    })),
                    subtotal: toNumber(freshMetadata.subtotal, toNumber(fullOrder.total_amount, 0)),
                    fee: toNumber(freshMetadata.payment_fee, 0),
                    total: fullOrder.total_amount
                  });

                  const latestForEmail = await getOrderSnapshot(order.id, true);
                  const emailSentMetadata = {
                    ...(latestForEmail.metadata || freshMetadata),
                    email_sent: true,
                    email_sent_at: nowIso()
                  };

                  await supabase
                    .from('orders')
                    .update({
                      metadata: emailSentMetadata
                    })
                    .eq('id', order.id);

                  setOrderMetadataCache(order.id, emailSentMetadata);

                  logger.dev('[Webhook] Order PIN email sent to:', freshMetadata.customer_email);
                }
              }
            } catch (emailError) {
              logger.error(' [Webhook] Email sending error:', emailError);
              const latestForError = await getOrderSnapshot(order.id, true);
              const emailErrorMetadata = {
                ...(latestForError.metadata || freshMetadata),
                email_sent: false,
                email_error: String(emailError)
              };

              await supabase
                .from('orders')
                .update({
                  metadata: emailErrorMetadata
                })
                .eq('id', order.id);

              setOrderMetadataCache(order.id, emailErrorMetadata);
            }
          } else {
            logger.dev('[Webhook] Skipping email:', {
              hasEmail: !!freshMetadata?.customer_email,
              hasPin: !!freshMetadata?.pin,
              alreadySent: freshMetadata?.email_sent
            });
          }

          try {
            const orderItems = await getOrderItemsByKey(order.id, 'product_name, quantity, price, variant_id');
            const firstItem = toObject(orderItems?.[0]);

            if (Object.keys(firstItem).length > 0) {
              await notifyOwnerNewOrder({
                order_id: order.id,
                customer_telegram_id: 'Web Checkout',
                customer_name: order.metadata?.customer_name || order.user_name || order.metadata?.customer_email || 'Web Customer',
                product_name: String(firstItem.product_name || ''),
                variant_name: null,
                quantity: toNumber(firstItem.quantity, 1),
                payment_method: 'QRIS',
                total_amount: order.total_amount,
                order_status: 'paid',
                created_at: order.created_at
              });
              logger.dev('[Webhook] Owner notification sent for web checkout order');
            }
          } catch (notifyError) {
            logger.error(' [Webhook] Owner notification error:', notifyError);
          }

          const latestOrderData = await getOrderSnapshot(order.id, true);
          let finalStatus: string;
          if (hasDigitalItems && !allItemsDelivered) {
            finalStatus = latestOrderData?.status || 'confirmed';
          } else if (hasDigitalItems && allItemsDelivered) {
            finalStatus = 'delivered';
          } else {
            finalStatus = 'confirmed';
          }

          await supabase
            .from('orders')
            .update({
              status: finalStatus,
              metadata: {
                ...(latestOrderData?.metadata || toObject(order.metadata)),
                webhook_processed: true,
                notification_sent: true,
                notification_sent_at: new Date().toISOString(),
                notification_sent_by: 'sekalipay_webhook_web',
                payment_completed_at: new Date().toISOString()
              }
            })
            .eq('id', order.id);

          if (order.store_id && order.total_amount) {
            calculateAndRecordPlatformFee(supabase, {
              orderId: order.id,
              storeId: order.store_id,
              orderAmount: order.total_amount
            }).catch((err: unknown) => logger.error('[Webhook] Platform fee error (web):', err));
          }

          return NextResponse.json({
            status: 'success',
            message: 'Web checkout order processed',
            order_id: order.id
          });
        }

        return NextResponse.json({
          status: 'success',
          message: isAlreadyProcessed ? 'Order already processed' : 'Order status unchanged'
        });
      }


      logger.error(' [Webhook] Transaction not found in any table:', invoice);
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    const transaction = transactions[0];
    logger.dev('[Webhook] Found transaction:', {
      id: transaction.id,
      type: transaction.reference_type,
      amount: transaction.amount,
      metadata: transaction.metadata
    });


    const isPaymentSuccess = isPaymentCompleted(status || '');
    const isAlreadyProcessed = isPaymentCompleted(transaction.metadata?.payment_status || '');

    logger.dev('[Webhook] Payment status:', status);
    logger.dev('[Webhook] Is payment successful:', isPaymentSuccess);
    logger.dev('[Webhook] Already processed:', isAlreadyProcessed);

    if (isPaymentSuccess && !isAlreadyProcessed) {
      logger.dev('[Webhook] Processing successful payment:', invoice);

      const isProductOrder = transaction.reference_type === 'order' && (transaction.metadata?.transaction_type === 'product_purchase' || transaction.metadata?.transaction_type === 'product_order');
      const isBalanceTopUp = transaction.reference_type === 'top_up' && !transaction.metadata?.is_subscription;
      const isSubscriptionPayment = transaction.reference_type === 'top_up' && transaction.metadata?.is_subscription === true;

      logger.dev('[Webhook] Transaction type:', {
        reference_type: transaction.reference_type,
        isProductOrder,
        isBalanceTopUp,
        isSubscriptionPayment,
        customer_id: transaction.customer_id || 'null'
      });

      let customer: { id: string; telegram_id: string | number | null } | null = null;

      if (isProductOrder || isBalanceTopUp) {
        if (!transaction.customer_id) {
          logger.error(' [Webhook] Missing customer_id for non-subscription transaction');
          return NextResponse.json({ success: false, error: 'Invalid transaction: missing customer_id' }, { status: 400 });
        }

        const { data: customerData, error: customerError } = await supabase.from('customers').select('id, balance, telegram_id').eq('id', transaction.customer_id).single();

        if (customerError || !customerData) {
          logger.error('[Webhook] Customer not found:', customerError);
          return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
        }

        customer = customerData;
        logger.dev('[Webhook] Customer found:', customer.id);
      }

      if (isProductOrder) {
        logger.dev('[Webhook] Processing product order payment');

        const { data: order, error: orderError } = await supabase.from('orders').select('*').eq('id', transaction.reference_id).single();

        if (orderError || !order) {
          logger.error(' [Webhook] Order not found:', orderError);
          return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
        }

        const orderItems = await getOrderItemsByKey(order.id, 'quantity, product_id, variant_id', true);
        const orderItem = toObject(orderItems?.[0]);
        const orderMeta = toObject(order.metadata);
        const orderQuantity = toNumber(orderItem.quantity, toNumber(orderMeta.quantity, 1));
        logger.dev('[Webhook] Order quantity resolved:', { from_order_items: orderItem.quantity, from_metadata: orderMeta.quantity, final: orderQuantity });

        const productId = String(orderMeta.product_id || orderItem.product_id || '');
        let product = null;
        if (productId) {
          const { data: productData } = await supabase.from('products').select('*').eq('id', productId).single();
          product = productData;
        }

        const { data: claimed, error: orderUpdateError } = await supabase
          .from('orders')
          .update({
            payment_status: 'paid',
            status: 'confirmed',
            updated_at: new Date().toISOString(),
            metadata: {
              ...order.metadata,
              payment_status: 'paid',
              completed_at: new Date().toISOString(),
              claimed_by: 'sekalipay_webhook'
            }
          })
          .eq('id', order.id)
          .eq('payment_status', 'pending')
          .select('id')
          .maybeSingle();

        if (orderUpdateError) {
          logger.error(' [Webhook] Order update error:', orderUpdateError);
          return NextResponse.json({ success: false, error: 'Failed to update order' }, { status: 500 });
        }

        if (!claimed) {
          logger.dev(' [Webhook-Sekalipay] Order already claimed by another process, skipping:', order.id);
          return NextResponse.json({ success: true, message: 'Order already being processed', order_id: order.id });
        }

        logger.dev(' [Webhook-Sekalipay] Atomic claim acquired for order:', order.id);

        if (order.store_id && (order.total_amount || transaction.amount)) {
          calculateAndRecordPlatformFee(supabase, {
            orderId: order.id,
            storeId: order.store_id,
            orderAmount: order.total_amount || transaction.amount
          }).catch((err: unknown) => logger.error('[Webhook-Sekalipay] Platform fee error:', err));
        }

        if (!product) {
          logger.error(' [Webhook-Sekalipay] Product not found for order:', order.id, 'productId:', productId);
          await supabase.from('orders').update({
            metadata: { ...order.metadata, claimed_by: 'sekalipay_webhook', delivery_error: 'product_not_found', delivery_failed_at: new Date().toISOString() }
          }).eq('id', order.id);
          return NextResponse.json({ success: false, error: 'Product not found', order_id: order.id }, { status: 500 });
        }

        const variant_id =
          (typeof orderMeta.variant_id === 'string' ? orderMeta.variant_id : undefined) ||
          (typeof transaction.metadata?.variant_id === 'string' ? transaction.metadata.variant_id : undefined);

        logger.dev('[Webhook] Decrementing stock using centralized utility:', {
          product_id: product.id,
          variant_id: variant_id || 'none',
          quantity: orderQuantity
        });

        const stockResult = await decrementStockForOrder(supabase, {
          productId: product.id,
          variantId: variant_id,
          qty: orderQuantity,
          productType: product.product_type,
          orderId: order.id,
          path: 'webhook'
        });

        if (!stockResult.ok) {
          logger.error('[Webhook] Stock decrement failed:', stockResult.reason);
        } else {
          logger.dev('[Webhook] Stock decremented successfully:', {
            newStock: stockResult.newStock,
            variant_id: variant_id || 'none'
          });
        }

        if (product.product_type === 'digital') {
          let allocatedCount = 0;
          const existingAccounts = await getUsedAccounts(order.id);

          if (existingAccounts.length > 0) {
            logger.dev(` [Webhook-Sekalipay] Accounts already allocated for order ${order.id}: ${existingAccounts.length} accounts (IDEMPOTENT - skipping allocation)`);
            allocatedCount = existingAccounts.length;
          } else {
            const reservedAccountIds = toStringArray(orderMeta.reserved_account_ids);
            let reservationConfirmed = false;

            if (reservedAccountIds.length >= orderQuantity) {
              logger.dev(`[Webhook-Sekalipay] Found ${reservedAccountIds.length} pre-reserved accounts for order ${order.id}`);
              const result = await stockReservationService.confirmReservation(reservedAccountIds, order.id);

              if (result.success) {
                invalidateUsedAccounts(order.id);
                const confirmedAccounts = await getUsedAccounts(order.id, true);
                allocatedCount = confirmedAccounts.length || reservedAccountIds.length;
                reservationConfirmed = true;
                logger.dev(` [Webhook-Sekalipay] Confirmed ${allocatedCount} reserved accounts for order ${order.id}`);
              } else {
                logger.warn(` [Webhook-Sekalipay] Failed to confirm reserved accounts: ${result.error}, falling back to RPC`);
              }
            }

            if (!reservationConfirmed) {
              logger.dev('[Webhook-Sekalipay] Allocating', orderQuantity, 'accounts atomically for digital product');

              const { data: allocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
                p_product_id: product.id,
                p_variant_id: variant_id || null,
                p_order_id: order.id,
                p_quantity: orderQuantity
              });

              if (allocateError || !allocatedAccounts || allocatedAccounts.length === 0) {
                logger.error(' [Webhook-Sekalipay] Account allocation failed:', allocateError);

                await supabase
                  .from('orders')
                  .update({
                    status: 'failed',
                    metadata: {
                      ...order.metadata,
                      allocation_error: allocateError?.message || 'Insufficient stock',
                      allocation_failed_at: new Date().toISOString()
                    }
                  })
                  .eq('id', order.id);

                logger.warn('[Webhook-Sekalipay] Insufficient stock for order:', order.id);

                const customerEmail = order.metadata?.customer_email || order.email;
                if (customerEmail) {
                  try {
                    await sendRefundNotificationEmail({
                      to: customerEmail,
                      storeName: 'Store',
                      orderNumber: order.metadata?.order_number || `ORD-${order.id.slice(0, 8)}`,
                      reason: 'allocation_failed',
                      refundAmount: order.total_amount || 0,
                      originalAmount: order.total_amount || 0
                    });
                    logger.dev('[Webhook-Sekalipay] Refund notification sent for allocation failure');
                  } catch (emailErr) {
                    logger.error(' [Webhook-Sekalipay] Failed to send refund email:', emailErr);
                  }
                }

                return NextResponse.json({ success: false, error: 'Insufficient stock - order failed', order_id: order.id }, { status: 500 });
              }

              invalidateUsedAccounts(order.id);
              allocatedCount = allocatedAccounts.length;
              logger.dev(`[Webhook-Sekalipay] Allocated ${allocatedCount} new accounts for order ${order.id}`);
            }
          }

          if (allocatedCount < orderQuantity) {
            logger.warn(`[Webhook-Sekalipay] Partial allocation: ${allocatedCount}/${orderQuantity} accounts`);

            const pricePerItem = (order.total_amount || 0) / orderQuantity;
            const refundAmount = pricePerItem * (orderQuantity - allocatedCount);

            await supabase
              .from('orders')
              .update({
                status: 'partial',
                metadata: {
                  ...order.metadata,
                  partial_delivery: true,
                  requested_quantity: orderQuantity,
                  delivered_quantity: allocatedCount,
                  partial_refund_amount: refundAmount
                }
              })
              .eq('id', order.id);

            const customerEmail = order.metadata?.customer_email || order.email;
            if (customerEmail) {
              try {
                await sendRefundNotificationEmail({
                  to: customerEmail,
                  storeName: 'Store',
                  orderNumber: order.metadata?.order_number || `ORD-${order.id.slice(0, 8)}`,
                  reason: 'partial_delivery',
                  refundAmount: refundAmount,
                  originalAmount: order.total_amount || 0,
                  requestedQuantity: orderQuantity,
                  deliveredQuantity: allocatedCount
                });
                logger.dev('[Webhook-Sekalipay] Partial refund notification sent');
              } catch (emailErr) {
                logger.error(' [Webhook-Sekalipay] Failed to send partial refund email:', emailErr);
              }
            }

            logger.dev(` [Webhook-Sekalipay] Partial delivery: ${allocatedCount} accounts assigned`);
          } else {
            const fullDeliveryStatus = product.product_type === 'digital' ? 'delivered' : 'confirmed';
            await supabase.from('orders').update({ status: fullDeliveryStatus }).eq('id', order.id);

            logger.dev(`[Webhook-Sekalipay] Full delivery: ${allocatedCount} accounts assigned to order:`, order.id, 'status:', fullDeliveryStatus);
          }
        }

        logger.dev(`[Webhook] Product order completed: ${order.id}`);

        let accountDetailsList: Array<{ email: string; password: string; notes: string | null }> = [];

        if (product.product_type === 'digital') {
          const assignedAccounts = await getUsedAccounts(order.id, true);

          if (assignedAccounts && assignedAccounts.length > 0) {
            accountDetailsList = assignedAccounts.map((acc) => ({
              email: acc.email || '',
              password: acc.password || '',
              notes: acc.notes || null
            }));
            logger.dev(`[Webhook] Found ${accountDetailsList.length} allocated accounts for delivery`);
          }
        }

        let variantNotes: string | null = null;
        if (variant_id) {
          const { data: variantData } = await supabase.from('product_variants').select('metadata').eq('id', variant_id).single();

          if (variantData?.metadata?.telegram_note) {
            variantNotes = variantData.metadata.telegram_note;
          }
        }

        const freshOrder = await getOrderSnapshot(order.id, true);

        const isNotificationAlreadySent = freshOrder?.metadata?.notification_sent === true;

        if (isNotificationAlreadySent) {
          logger.dev('[Webhook] Notification already sent (fresh check), skipping duplicate');
        } else {
          try {
            const notificationResponse = await fetch(getInternalApiUrl('/api/telegram/notify-product-delivery'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                telegram_user_id: customer?.telegram_id,
                order_id: order.id,
                product_id: product.id,
                variant_id: variant_id || null,
                product_name: product.name,
                quantity: orderQuantity,
                total_amount: transaction.amount,
                user_name: order.user_name,
                notes: order.notes,
                account_details_list: accountDetailsList,
                variant_notes: variantNotes
              })
            });

            if (notificationResponse.ok) {
              logger.dev('[Webhook] Product delivery notification sent with', accountDetailsList.length, 'accounts');

              const freshOrderForNotifSek = await getOrderSnapshot(order.id, true);
              const freshMetaForNotifSek = (freshOrderForNotifSek?.metadata || toObject(order.metadata)) as Record<string, unknown>;

              await supabase
                .from('orders')
                .update({
                  metadata: {
                    ...freshMetaForNotifSek,
                    webhook_processed: true,
                    notification_sent: true,
                    notification_sent_at: new Date().toISOString(),
                    notification_sent_by: 'sekalipay_webhook'
                  }
                })
                .eq('id', order.id);

              setOrderMetadataCache(order.id, {
                ...freshMetaForNotifSek,
                webhook_processed: true,
                notification_sent: true,
                notification_sent_at: new Date().toISOString(),
                notification_sent_by: 'sekalipay_webhook'
              });
            } else {
              logger.error(' [Webhook] Failed to send product delivery notification');
            }
          } catch (notificationError) {
            logger.error(' [Webhook] Notification error:', notificationError);
          }
        }

        try {
          await supabase
            .from('customer_balance_transactions')
            .update({
              metadata: {
                ...transaction.metadata,
                payment_status: 'completed',
                webhook_processed_at: new Date().toISOString()
              }
            })
            .eq('id', transaction.id);

          setTransactionMetadataCache(transaction.id, {
            ...toObject(transaction.metadata),
            payment_status: 'completed',
            webhook_processed_at: new Date().toISOString()
          });

          logger.dev('[Webhook] Transaction metadata updated to completed');
        } catch (txnUpdateError) {
          logger.warn('[Webhook] Failed to update transaction metadata:', txnUpdateError);
        }

        try {
          await notifyOwnerNewOrder({
            order_id: order.id,
            customer_telegram_id: customer?.telegram_id?.toString() || 'Bot Order',
            customer_name: order.user_name || 'Customer',
            product_name: product.name,
            variant_name: null,
            quantity: orderQuantity,
            payment_method: 'QRIS (Sekalipay)',
            total_amount: order.total_amount || transaction.amount,
            order_status: 'paid',
            created_at: order.created_at
          });
          logger.dev('[Webhook-Sekalipay] Owner notification sent for bot order');
        } catch (notifyError) {
          logger.error('[Webhook-Sekalipay] Owner notification error:', notifyError);
        }

        return NextResponse.json({
          success: true,
          message: 'Product order processed successfully',
          invoice: invoice,
          order_id: order.id,
          product_name: product.name,
          quantity: orderQuantity,
          amount: transaction.amount
        });
      } else if (isBalanceTopUp) {
        logger.dev('[Webhook] Processing balance top-up payment');

        const CLAIM_TIMEOUT_MS = 60000;
        const existingClaimAt = transaction.metadata?.processing_claimed_at;
        const isClaimExpired = existingClaimAt &&
          (Date.now() - new Date(existingClaimAt).getTime() > CLAIM_TIMEOUT_MS) &&
          transaction.metadata?.payment_status !== 'completed';

        let claimed = null;
        let claimError = null;

        if (isClaimExpired) {
          logger.dev('[Webhook-Sekalipay] Expired claim detected, forcing re-claim:', transaction.id);
          const result = await supabase
            .from('customer_balance_transactions')
            .update({
              metadata: {
                ...transaction.metadata,
                processing_claimed_by: 'sekalipay_webhook',
                processing_claimed_at: new Date().toISOString(),
                previous_claim_expired: true
              }
            })
            .eq('id', transaction.id)
            .select('id')
            .maybeSingle();
          claimed = result.data;
          claimError = result.error;
        } else {
          const result = await supabase
            .from('customer_balance_transactions')
            .update({
              metadata: {
                ...transaction.metadata,
                processing_claimed_by: 'sekalipay_webhook',
                processing_claimed_at: new Date().toISOString()
              }
            })
            .eq('id', transaction.id)
            .is('metadata->>processing_claimed_by', null)
            .select('id')
            .maybeSingle();
          claimed = result.data;
          claimError = result.error;
        }

        if (claimError) {
          logger.warn('[Webhook] Claim error (non-fatal):', claimError);
        }

        if (!claimed && !isClaimExpired) {
          logger.dev(' [Webhook-Sekalipay] Topup already claimed by another process, skipping:', transaction.id);
          return NextResponse.json({
            success: true,
            message: 'Payment already being processed by another process',
            invoice: invoice
          });
        }

        logger.dev(' [Webhook-Sekalipay] Topup claim acquired:', transaction.id);

        const { data: result, error: rpcError } = await supabase
          .rpc('process_topup_payment', {
            p_transaction_id: transaction.id,
            p_customer_id: customer?.id,
            p_amount: transaction.amount
          })
          .single();

        if (rpcError || !result) {
          logger.error(' [Webhook] RPC error:', rpcError);
          return NextResponse.json({ success: false, error: 'Failed to process topup payment' }, { status: 500 });
        }

        const rpcResult = result as { success: boolean; already_processed: boolean; new_balance: number; balance_before: number };

        if (rpcResult.already_processed) {
          logger.dev(' [Webhook] Payment already processed by another request');
          return NextResponse.json({
            success: true,
            message: 'Payment already processed',
            invoice: invoice
          });
        }

        if (!rpcResult.success) {
          logger.error(' [Webhook] Payment processing failed');
          return NextResponse.json({ success: false, error: 'Payment processing failed' }, { status: 500 });
        }

        const currentBalance = rpcResult.balance_before;
        const newBalance = rpcResult.new_balance;

        logger.dev(`[Webhook] Balance updated via webhook: ${currentBalance} -> ${newBalance}`);

        const freshTxnMetadata = await getTransactionMetadata(transaction.id, true);

        const txnMetadataBeforeNotify = {
          ...freshTxnMetadata,
          webhook_data: body,
          notification_sent: false
        };

        await supabase
          .from('customer_balance_transactions')
          .update({
            metadata: txnMetadataBeforeNotify
          })
          .eq('id', transaction.id);

        setTransactionMetadataCache(transaction.id, txnMetadataBeforeNotify);

        try {
          const notifyUrl = getInternalApiUrl('/api/telegram/notify-topup-success');
          logger.dev('[Webhook] Calling notify-topup-success endpoint...');

          const notifyRes = await fetch(notifyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              telegram_user_id: customer?.telegram_id,
              customer_id: customer?.id,
              amount: transaction.amount,
              new_balance: newBalance,
              transaction_id: transaction.id
            })
          });

          if (notifyRes.ok) {
            const notifyData = await notifyRes.json();
            logger.dev('[Webhook] Topup notification sent via notify endpoint:', notifyData.bot_source);

            const latestTxnMetadata = await getTransactionMetadata(transaction.id, true);

            const txnMetadataAfterNotify = {
              ...latestTxnMetadata,
              webhook_data: body,
              notification_sent: true
            };

            await supabase
              .from('customer_balance_transactions')
              .update({
                metadata: txnMetadataAfterNotify
              })
              .eq('id', transaction.id);

            setTransactionMetadataCache(transaction.id, txnMetadataAfterNotify);
          } else {
            const errorText = await notifyRes.text();
            logger.warn('[Webhook] Notify endpoint failed:', errorText);
          }
        } catch (notifyErr) {
          logger.error(' [Webhook] Failed to call notify-topup-success:', notifyErr);
        }

        return NextResponse.json({
          success: true,
          message: 'Payment processed successfully',
          invoice: invoice,
          amount: transaction.amount,
          new_balance: newBalance
        });
      } else if (isSubscriptionPayment) {

        logger.dev('[Webhook] Processing subscription payment');

        const userId = transaction.metadata?.user_id;
        const planSlug = transaction.metadata?.plan_slug;

        if (!userId || !planSlug) {
          logger.error(' [Webhook] Missing subscription payment data:', { userId, planSlug });
          return NextResponse.json({ success: false, error: 'Invalid subscription payment data' }, { status: 400 });
        }

        try {

          const activateResponse = await fetch(getInternalApiUrl('/api/subscription/activate-payment'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'SekalipayWebhook/1.0'
            },
            body: JSON.stringify({
              userId: userId,
              planSlug: planSlug,
              transactionId: transaction.id,
              invoice: invoice,
              amount: transaction.amount
            })
          });

          if (!activateResponse.ok) {
            const errorData = await activateResponse.json();
            logger.error(' [Webhook] Subscription activation failed:', errorData);
            return NextResponse.json({ success: false, error: 'Failed to activate subscription' }, { status: 500 });
          }

          const activationData = await activateResponse.json();
          logger.dev('[Webhook] Subscription activated successfully:', activationData);


          const { error: transactionUpdateError } = await supabase
            .from('customer_balance_transactions')
            .update({
              metadata: {
                ...transaction.metadata,
                payment_status: 'paid',
                processed_at: new Date().toISOString(),
                subscription_activated: true
              }
            })
            .eq('id', transaction.id);

          if (transactionUpdateError) {
            logger.error(' [Webhook] Transaction update error:', transactionUpdateError);
          }

          return NextResponse.json({
            success: true,
            message: 'Subscription payment processed successfully',
            invoice: invoice,
            amount: transaction.amount,
            plan: planSlug,
            subscription_id: activationData.subscription_id
          });
        } catch (activationError) {
          logger.error(' [Webhook] Subscription activation error:', activationError);
          return NextResponse.json({ success: false, error: 'Failed to process subscription payment' }, { status: 500 });
        }
      }
    }


    logger.dev(' [Webhook] Payment status:', status, 'Already processed:', isAlreadyProcessed);

    return NextResponse.json({
      success: true,
      message: 'Webhook received',
      status: status
    });
  } catch (error) {
    logger.error(' [Webhook] Sekalipay webhook error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(_request: NextRequest) {
  return NextResponse.json({
    message: 'Sekalipay webhook endpoint',
    status: 'active'
  });
}
