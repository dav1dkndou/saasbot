import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { notifyOwnerNewOrder } from '@/lib/notify-owner';
import { stockReservationService } from '@/services/stock';
import { decrementStockForOrder } from '@/lib/stock';
import { calculateAndRecordPlatformFee } from '@/lib/platform-fee';

type JsonRecord = Record<string, unknown>;

type OrderBasic = {
  id: string;
  payment_status: string | null;
  metadata: JsonRecord | null;
};

type StoreBotRelation = {
  slug: string | null;
};

type FullOrderStore = {
  name: string | null;
  slug?: string | null;
  bots?: StoreBotRelation | StoreBotRelation[] | null;
};

type FullOrderItem = {
  product_name: string | null;
  quantity: number | null;
  price: number | null;
};

type FullOrder = {
  id: string;
  store_id: string | null;
  total_amount: number | null;
  metadata: JsonRecord | null;
  user_name: string | null;
  created_at: string | null;
  stores: FullOrderStore | FullOrderStore[] | null;
  order_items: FullOrderItem[] | null;
};

type AllocOrderItem = {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  products: { id: string; product_type: string | null } | Array<{ id: string; product_type: string | null }> | null;
};

type StockOrderItem = {
  product_id: string;
  variant_id: string | null;
  quantity: number;
  products: { id: string; product_type: string | null } | Array<{ id: string; product_type: string | null }> | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 10_000;
const FULL_ORDER_CACHE_TTL_MS = 10_000;
const ORDER_ITEMS_CACHE_TTL_MS = 8_000;

const orderBasicCache = new Map<string, CacheEntry<OrderBasic>>();
const fullOrderCache = new Map<string, CacheEntry<FullOrder>>();
const allocItemsCache = new Map<string, CacheEntry<AllocOrderItem[]>>();
const stockItemsCache = new Map<string, CacheEntry<StockOrderItem[]>>();

const orderBasicInFlight = new Map<string, Promise<OrderBasic | null>>();
const fullOrderInFlight = new Map<string, Promise<FullOrder | null>>();
const allocItemsInFlight = new Map<string, Promise<AllocOrderItem[]>>();
const stockItemsInFlight = new Map<string, Promise<StockOrderItem[]>>();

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
  return typeof value === 'string' ? value : fallback;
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

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function toProductType(value: unknown): 'physical' | 'digital' {
  return value === 'digital' ? 'digital' : 'physical';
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

function clearOrderCaches(orderId: string): void {
  orderBasicCache.delete(`order-basic:${orderId}`);
  fullOrderCache.delete(`order-full:${orderId}`);
  allocItemsCache.delete(`order-alloc:${orderId}`);
  stockItemsCache.delete(`order-stock:${orderId}`);
}

async function loadOrderBasic(orderId: string): Promise<OrderBasic | null> {
  const cacheKey = `order-basic:${orderId}`;
  const cached = getFromCache(orderBasicCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = orderBasicInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<OrderBasic | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('orders').select('id, payment_status, metadata').eq('id', orderId).single();
    if (error || !data) {
      return null;
    }
    const order = data as OrderBasic;
    setCache(orderBasicCache, cacheKey, order, ORDER_CACHE_TTL_MS);
    return order;
  })();

  orderBasicInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    orderBasicInFlight.delete(cacheKey);
  }
}

async function loadFullOrder(orderId: string): Promise<FullOrder | null> {
  const cacheKey = `order-full:${orderId}`;
  const cached = getFromCache(fullOrderCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = fullOrderInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<FullOrder | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('orders')
      .select(
        `
          *,
          stores!inner(name, bots!inner(slug)),
          order_items(product_name, quantity, price)
        `
      )
      .eq('id', orderId)
      .single();

    if (error || !data) {
      return null;
    }

    const fullOrder = data as FullOrder;
    setCache(fullOrderCache, cacheKey, fullOrder, FULL_ORDER_CACHE_TTL_MS);
    return fullOrder;
  })();

  fullOrderInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    fullOrderInFlight.delete(cacheKey);
  }
}

async function loadAllocationItems(orderId: string): Promise<AllocOrderItem[]> {
  const cacheKey = `order-alloc:${orderId}`;
  const cached = getFromCache(allocItemsCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = allocItemsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<AllocOrderItem[]> => {
    const supabase = createServiceRoleSupabase();
    const { data } = await supabase
      .from('order_items')
      .select(
        `
          id,
          product_id,
          variant_id,
          quantity,
          products!inner(id, product_type)
        `
      )
      .eq('order_id', orderId);

    const items = (data ?? []) as AllocOrderItem[];
    setCache(allocItemsCache, cacheKey, items, ORDER_ITEMS_CACHE_TTL_MS);
    return items;
  })();

  allocItemsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    allocItemsInFlight.delete(cacheKey);
  }
}

async function loadStockItems(orderId: string): Promise<StockOrderItem[]> {
  const cacheKey = `order-stock:${orderId}`;
  const cached = getFromCache(stockItemsCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = stockItemsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<StockOrderItem[]> => {
    const supabase = createServiceRoleSupabase();
    const { data } = await supabase
      .from('order_items')
      .select(
        `
          product_id,
          variant_id,
          quantity,
          products!inner(id, product_type)
        `
      )
      .eq('order_id', orderId);

    const items = (data ?? []) as StockOrderItem[];
    setCache(stockItemsCache, cacheKey, items, ORDER_ITEMS_CACHE_TTL_MS);
    return items;
  })();

  stockItemsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    stockItemsInFlight.delete(cacheKey);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const orderId = toStringValue(body.orderId);

    if (!orderId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Order ID required'
        },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleSupabase();
    const order = await loadOrderBasic(orderId);

    if (!order) {
      return NextResponse.json(
        {
          success: false,
          error: 'Pesanan tidak ditemukan'
        },
        { status: 404 }
      );
    }

    const metadata = asRecord(order.metadata);

    if (['paid', 'completed', 'success'].includes(order.payment_status ?? '')) {
      return NextResponse.json({
        success: true,
        payment_status: order.payment_status,
        message: 'Pembayaran berhasil'
      });
    }

    const invoice = toStringValue(metadata.invoice);
    const gateway = toStringValue(metadata.gateway);

    if (invoice && gateway) {
      try {
        const gatewayRefId = toStringValue(metadata.gateway_ref_id);

        logger.dev('[CheckStatus] Checking payment status:', { orderId, gateway, invoice, gatewayRefId });

        let gatewayStatus: string | null = null;

        if (gateway === 'sekalipay') {
          const refToCheck = gatewayRefId || invoice;
          const checkResult = await getSekalipayPaymentStatus(refToCheck);

          if (checkResult.status && checkResult.data) {
            gatewayStatus = checkResult.data.status?.toLowerCase();
            logger.dev('[CheckStatus] Sekalipay status:', gatewayStatus);
          }
        } else if (gateway === 'sakurupiah') {
          try {
            const sakuResult = await getSakurupiahStatus(invoice);
            if (sakuResult.success && sakuResult.data) {
              gatewayStatus = sakuResult.data?.data?.status?.toLowerCase() || sakuResult.data?.status?.toLowerCase() || null;
              logger.dev('[CheckStatus] Sakurupiah status:', gatewayStatus);
            }
          } catch (sakurupiahError) {
            logger.error('[CheckStatus] Sakurupiah check failed:', sakurupiahError);
          }
        }

        if (gatewayStatus && isPaymentCompleted(gatewayStatus)) {
          if (Boolean(metadata.email_sent)) {
            logger.dev('[CheckStatus] Email already sent, skipping');
            return NextResponse.json({
              success: true,
              payment_status: 'paid',
              message: 'Pembayaran berhasil'
            });
          }

          const fullOrder = await loadFullOrder(orderId);

          if (!fullOrder) {
            logger.error('[CheckStatus] Failed to fetch full order');
          }

          const { data: checkStatusClaimed, error: checkStatusClaimError } = await supabase
            .from('orders')
            .update({
              payment_status: 'paid',
              status: 'confirmed',
              updated_at: new Date().toISOString(),
              metadata: {
                ...metadata,
                paid_at: new Date().toISOString(),
                claimed_by: 'storefront_check_status'
              }
            })
            .eq('id', orderId)
            .eq('payment_status', 'pending')
            .select('id')
            .maybeSingle();

          if (checkStatusClaimError) {
            logger.warn('[CheckStatus] Claim error:', checkStatusClaimError);
          }

          if (!checkStatusClaimed) {
            logger.dev('[CheckStatus] Order already claimed by another process, skipping:', orderId);
            return NextResponse.json({
              success: true,
              payment_status: 'paid',
              message: 'Pembayaran berhasil'
            });
          }

          logger.dev('[CheckStatus] Atomic claim acquired, order updated to paid:', orderId);
          clearOrderCaches(orderId);

          if (fullOrder?.store_id && fullOrder?.total_amount) {
            calculateAndRecordPlatformFee(supabase, {
              orderId: orderId,
              storeId: fullOrder.store_id,
              orderAmount: fullOrder.total_amount
            }).catch((err: unknown) => logger.error('[CheckStatus] Platform fee error:', err));
          }

          try {
            const orderItems = await loadAllocationItems(orderId);

            logger.dev('[CheckStatus] Order items:', orderItems?.length || 0);

            if (orderItems && orderItems.length > 0) {
              for (const item of orderItems) {
                const product = firstFromRelation(item.products);
                if (product?.product_type === 'digital') {
                  const { data: existingAccounts, error: existingError } = await supabase
                    .from('product_accounts')
                    .select('id')
                    .eq('order_id', orderId)
                    .eq('status', 'used');

                  if (!existingError && existingAccounts && existingAccounts.length >= item.quantity) {
                    logger.dev(` [CheckStatus] Accounts already allocated for order ${orderId}: ${existingAccounts.length} (IDEMPOTENT - skipping)`);
                    continue;
                  }

                  logger.dev('[CheckStatus] Allocating accounts for digital product:', {
                    product_id: item.product_id,
                    variant_id: item.variant_id,
                    quantity: item.quantity
                  });

                  const orderMeta = asRecord(fullOrder?.metadata);
                  const reservedAccountIds = toStringArray(orderMeta.reserved_account_ids);

                  if (reservedAccountIds.length >= item.quantity) {
                    logger.dev(`[CheckStatus] Using ${reservedAccountIds.length} pre-reserved accounts for order ${orderId}`);
                    const result = await stockReservationService.confirmReservation(reservedAccountIds, orderId);

                    if (result.success) {
                      logger.dev(` [CheckStatus] Confirmed ${reservedAccountIds.length} reserved accounts for order ${orderId}`);
                      continue; // Successfully used reserved accounts
                    } else {
                      logger.warn(` [CheckStatus] Failed to confirm reserved accounts, falling back to RPC:`, result.error);
                    }
                  }

                  const { data: allocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
                    p_product_id: item.product_id,
                    p_variant_id: item.variant_id || null,
                    p_order_id: orderId,
                    p_quantity: item.quantity
                  });

                  if (allocateError) {
                    logger.error(' [CheckStatus] Account allocation failed:', allocateError);
                  } else if (allocatedAccounts && allocatedAccounts.length > 0) {
                    logger.dev('[CheckStatus] Allocated', allocatedAccounts.length, 'accounts atomically');
                  } else {
                    logger.warn(' [CheckStatus] No available accounts for product:', item.product_id);
                  }
                }
              }
            }
          } catch (assignError) {
            logger.error(' [CheckStatus] Account assignment error:', assignError);
          }

          try {
            const stockItems = await loadStockItems(orderId);

            if (stockItems && stockItems.length > 0) {
              for (const item of stockItems) {
                const product = firstFromRelation(item.products);
                const stockResult = await decrementStockForOrder(supabase, {
                  productId: item.product_id,
                  variantId: item.variant_id || undefined,
                  qty: item.quantity,
                  productType: toProductType(product?.product_type),
                  orderId: orderId,
                  path: 'storefront_check_status'
                });
                if (!stockResult.ok) {
                  logger.warn('[CheckStatus] Stock decrement failed for product:', item.product_id, stockResult.reason);
                }
              }
            }
          } catch (stockError) {
            logger.error('[CheckStatus] Stock decrement error:', stockError);
          }

          const customerEmail = toStringValue(metadata.customer_email);
          const pin = toStringValue(metadata.pin);
          if (fullOrder && customerEmail && pin) {
            try {
              const { sendOrderPinEmail } = await import('@/lib/email');
              const store = firstFromRelation(fullOrder.stores);
              const storeBot = firstFromRelation(store?.bots);
              const storeSlug = toStringValue(storeBot?.slug, toStringValue(store?.slug));
              const appUrl = process.env.NEXT_PUBLIC_APP_URL || '';
              const fullOrderItems = Array.isArray(fullOrder.order_items) ? fullOrder.order_items : [];

              await sendOrderPinEmail({
                to: customerEmail,
                storeName: toStringValue(store?.name, 'Store'),
                orderNumber: toStringValue(metadata.order_number, `ORD-${orderId.slice(0, 8)}`),
                pin,
                orderLink: `${appUrl}/store/${storeSlug}/invoice/${orderId}`,
                items: fullOrderItems.map(item => ({
                  name: toStringValue(item.product_name),
                  quantity: typeof item.quantity === 'number' ? item.quantity : 0,
                  price: toNumber(item.price)
                })),
                subtotal: toNumber(metadata.subtotal ?? fullOrder.total_amount),
                fee: toNumber(metadata.payment_fee ?? 0),
                total: toNumber(fullOrder.total_amount)
              });

              const { data: latestForEmail } = await supabase.from('orders').select('metadata').eq('id', orderId).single();
              await supabase
                .from('orders')
                .update({
                  metadata: {
                    ...(latestForEmail?.metadata || metadata),
                    email_sent: true,
                    email_sent_at: new Date().toISOString()
                  }
                })
                .eq('id', orderId);

              logger.dev('[CheckStatus] Order email sent to:', customerEmail);
            } catch (emailError) {
              logger.error('[CheckStatus] Failed to send email:', emailError);
              await supabase
                .from('orders')
                .update({
                  metadata: {
                    ...metadata,
                    email_sent: false,
                    email_error: String(emailError)
                  }
                })
                .eq('id', orderId);
            }
          }

          try {
            const orderItemsList = Array.isArray(fullOrder?.order_items) ? fullOrder.order_items : [];
            const firstItem = orderItemsList?.[0];
            if (firstItem) {
              await notifyOwnerNewOrder({
                order_id: orderId,
                customer_telegram_id: customerEmail || 'Web Checkout',
                customer_name: toStringValue(metadata.customer_name, toStringValue(fullOrder?.user_name)),
                product_name: toStringValue(firstItem.product_name),
                variant_name: null,
                quantity: typeof firstItem.quantity === 'number' ? firstItem.quantity : 0,
                payment_method: 'QRIS',
                total_amount: toNumber(fullOrder?.total_amount),
                order_status: 'paid',
                created_at: toStringValue(fullOrder?.created_at, new Date().toISOString())
              });
              logger.dev('[CheckStatus] Owner notification sent (polling fallback)');
            }
          } catch (notifyError) {
            logger.error('[CheckStatus] Owner notification error:', notifyError);
          }

          return NextResponse.json({
            success: true,
            payment_status: 'paid',
            message: 'Pembayaran berhasil'
          });
        } else if (gatewayStatus && ['expired', 'cancelled', 'failed'].includes(gatewayStatus)) {
          await supabase
            .from('orders')
            .update({
              payment_status: gatewayStatus,
              status: 'cancelled'
            })
            .eq('id', orderId);

          return NextResponse.json({
            success: true,
            payment_status: gatewayStatus,
            message: 'Pembayaran gagal atau kadaluarsa'
          });
        }
      } catch (checkError) {
        logger.error('[CheckStatus] Gateway check failed:', checkError);
      }
    }

    return NextResponse.json({
      success: true,
      payment_status: order.payment_status,
      message: 'Menunggu pembayaran'
    });
  } catch (error) {
    logger.error(' [CheckStatus] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error'
      },
      { status: 500 }
    );
  }
}
