import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { decrementStockForOrder } from '@/lib/stock';
import { CacheInvalidation } from '@/lib/cache-keys';
import { isPaymentCompleted } from '@/lib/constants';
import { calculateAndRecordPlatformFee } from '@/lib/platform-fee';
import { notifyOwnerNewOrder } from '@/lib/notify-owner';
import { sendProductDeliveryNotification } from '@/lib/notification-handler';
import { trackUserAction } from '@/lib/subscription-middleware';
import { stockReservationService } from '@/services/stock';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonMap = Record<string, unknown>;

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type PaymentRequestBody = {
  invoice?: string;
  source?: string;
  webhook_data?: JsonMap;
  polling_data?: JsonMap;
};

type ProductRow = {
  id: string;
  name?: string | null;
  product_type?: string | null;
};

type OrderItemRow = {
  order_id: string;
  product_id?: string | null;
  product_name?: string | null;
  variant_name?: string | null;
  quantity?: number | null;
};

type OrderRow = {
  id: string;
  store_id?: string | null;
  product_id?: string | null;
  telegram_user_id?: string | number | null;
  user_name?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  status?: string | null;
  total_amount?: number | null;
  notes?: string | null;
  created_at?: string | null;
  metadata?: JsonMap | null;
  products?: ProductRow | null;
};

type BalanceTransactionRow = {
  id: string;
  amount: number;
  customer_id?: string | null;
  store_id?: string | null;
  status?: string | null;
  reference_id?: string | null;
  reference_type?: string | null;
  metadata?: JsonMap | null;
};

type AccountDetail = {
  email: string;
  password: string;
  notes?: string | null;
};

type GatewayStatus = {
  paymentStatus: string;
  isCompleted: boolean;
};

const GATEWAY_STATUS_CACHE_TTL_MS = 10_000;
const PRODUCT_CACHE_TTL_MS = 20_000;
const STORE_CACHE_TTL_MS = 20_000;
const CUSTOMER_CACHE_TTL_MS = 20_000;
const BOT_CACHE_TTL_MS = 20_000;
const PROFILE_CACHE_TTL_MS = 20_000;

const inMemoryCache = new Map<string, CacheEntry<unknown>>();
const inFlightMap = new Map<string, Promise<unknown>>();

const getCached = <T,>(key: string): T | null => {
  const entry = inMemoryCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      inMemoryCache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCached = <T,>(key: string, data: T, ttlMs: number): void => {
  inMemoryCache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
};

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlightMap.get(key);
  if (current) {
    return current as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlightMap.delete(key);
  });

  inFlightMap.set(key, pending as Promise<unknown>);
  return pending;
};

const nowIso = (): string => new Date().toISOString();

const toObject = (value: unknown): JsonMap => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonMap;
};

const getString = (value: unknown): string | null => {
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const getNumber = (value: unknown): number | null => {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

const getBoolean = (value: unknown): boolean | null => {
  return typeof value === 'boolean' ? value : null;
};

const toPositiveInteger = (value: unknown, fallback = 1): number => {
  const n = getNumber(value);
  if (!n) {
    return fallback;
  }
  return n > 0 ? Math.floor(n) : fallback;
};

const toProductType = (value: unknown): 'digital' | 'physical' | undefined => {
  if (value === 'digital' || value === 'physical') {
    return value;
  }
  return undefined;
};

const mergeMetadata = (...parts: Array<JsonMap | null | undefined>): JsonMap => {
  const merged: JsonMap = {};
  for (const part of parts) {
    if (part && typeof part === 'object') {
      Object.assign(merged, part);
    }
  }
  return merged;
};

const getVariantId = (order: OrderRow | null, tx: BalanceTransactionRow | null): string | null => {
  const orderMeta = toObject(order?.metadata);
  const txMeta = toObject(tx?.metadata);

  return (
    getString(orderMeta.variant_id) ||
    getString((order as { variant_id?: unknown } | null)?.variant_id) ||
    getString(txMeta.variant_id)
  );
};

const getReservedAccountIds = (metadata: JsonMap | null | undefined): string[] => {
  const value = metadata?.reserved_account_ids;
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(item => typeof item === 'string' && item.length > 0);
};

const getGatewayStatusCached = async (gateway: 'sekalipay' | 'sakurupiah', invoice: string): Promise<GatewayStatus | null> => {
  const key = `gateway:${gateway}:${invoice}`;
  const cached = getCached<GatewayStatus | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const fromCache = getCached<GatewayStatus | null>(key);
    if (fromCache) {
      return fromCache;
    }

    let result: GatewayStatus | null = null;

    if (gateway === 'sekalipay') {
      const proxyResult = await getSekalipayPaymentStatus(invoice);
      if (proxyResult.status) {
        const status = (proxyResult.data?.status || 'pending').toLowerCase();
        result = { paymentStatus: status, isCompleted: isPaymentCompleted(status) };
      }
    } else {
      const sakuResult = await getSakurupiahStatus(invoice);
      if (sakuResult.success && sakuResult.data) {
        const status = sakuResult.data?.data?.status || sakuResult.data?.status || 'unknown';
        result = { paymentStatus: status, isCompleted: isPaymentCompleted(status) };
      }
    }

    setCached(key, result, GATEWAY_STATUS_CACHE_TTL_MS);
    return result;
  });
};

const resolvePaymentStatus = async (invoice: string, pollingData?: JsonMap): Promise<GatewayStatus> => {
  const providedStatus = getString(pollingData?.status);
  if (providedStatus) {
    return {
      paymentStatus: providedStatus,
      isCompleted: isPaymentCompleted(providedStatus)
    };
  }

  try {
    const sekalipay = await getGatewayStatusCached('sekalipay', invoice);
    if (sekalipay) {
      return sekalipay;
    }
  } catch (error) {
    logger.dev('[AutoProcess] Sekalipay check failed:', error instanceof Error ? error.message : 'Unknown');
  }

  try {
    const sakurupiah = await getGatewayStatusCached('sakurupiah', invoice);
    if (sakurupiah) {
      return sakurupiah;
    }
  } catch (error) {
    logger.dev('[AutoProcess] Sakurupiah check failed:', error instanceof Error ? error.message : 'Unknown');
  }

  throw new Error('Failed to check payment status from any gateway');
};

const getProductCached = async (supabase: ReturnType<typeof createServiceRoleSupabase>, productId: string): Promise<ProductRow | null> => {
  const key = `product:${productId}`;
  const cached = getCached<ProductRow | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const fromCache = getCached<ProductRow | null>(key);
    if (fromCache) {
      return fromCache;
    }

    const { data, error } = await supabase.from('products').select('*').eq('id', productId).single();
    const result = !error && data ? (data as ProductRow) : null;
    setCached(key, result, PRODUCT_CACHE_TTL_MS);
    return result;
  });
};

const getStoreCached = async (supabase: ReturnType<typeof createServiceRoleSupabase>, storeId: string) => {
  const key = `store:${storeId}`;
  const cached = getCached<{ bot_token?: string | null; user_id?: string | null } | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const fromCache = getCached<{ bot_token?: string | null; user_id?: string | null } | null>(key);
    if (fromCache) {
      return fromCache;
    }

    const { data, error } = await supabase.from('stores').select('bot_token, user_id').eq('id', storeId).single();
    const result = !error && data ? data : null;
    setCached(key, result, STORE_CACHE_TTL_MS);
    return result;
  });
};

const getCustomerTelegramCached = async (supabase: ReturnType<typeof createServiceRoleSupabase>, customerId: string): Promise<string | null> => {
  const key = `customer:telegram:${customerId}`;
  const cached = getCached<string | null>(key);
  if (cached !== null) {
    return cached;
  }

  return withInFlight(key, async () => {
    const fromCache = getCached<string | null>(key);
    if (fromCache !== null) {
      return fromCache;
    }

    const { data, error } = await supabase.from('customers').select('telegram_id').eq('id', customerId).single();
    const telegramId = !error ? getString(data?.telegram_id) : null;
    setCached(key, telegramId, CUSTOMER_CACHE_TTL_MS);
    return telegramId;
  });
};

const getBotByTokenCached = async (supabase: ReturnType<typeof createServiceRoleSupabase>, token: string) => {
  const key = `bot:token:${token}`;
  const cached = getCached<{ id: string; user_id?: string | null } | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const fromCache = getCached<{ id: string; user_id?: string | null } | null>(key);
    if (fromCache) {
      return fromCache;
    }

    const { data, error } = await supabase.from('bots').select('id, user_id').eq('telegram_token', token).single();
    const result = !error && data ? data : null;
    setCached(key, result, BOT_CACHE_TTL_MS);
    return result;
  });
};

const getProfileByUserIdCached = async (supabase: ReturnType<typeof createServiceRoleSupabase>, userId: string) => {
  const key = `profile:user:${userId}`;
  const cached = getCached<{ id: string } | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const fromCache = getCached<{ id: string } | null>(key);
    if (fromCache) {
      return fromCache;
    }

    const { data, error } = await supabase.from('profiles').select('id').eq('user_id', userId).single();
    const result = !error && data ? data : null;
    setCached(key, result, PROFILE_CACHE_TTL_MS);
    return result;
  });
};

const fetchOrderItems = async (supabase: ReturnType<typeof createServiceRoleSupabase>, orderId: string): Promise<OrderItemRow[]> => {
  const { data } = await supabase.from('order_items').select('*').eq('order_id', orderId);
  return (data || []) as OrderItemRow[];
};

const findOrderByInvoice = async (supabase: ReturnType<typeof createServiceRoleSupabase>, invoice: string): Promise<OrderRow | null> => {
  const key = `order-by-invoice:${invoice}`;
  return withInFlight(key, async () => {
    const { data } = await supabase
      .from('orders')
      .select('*')
      .or(`metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${invoice},metadata->>sakurupiah_invoice.eq.${invoice},metadata->>sakurupiah_trx_id.eq.${invoice},metadata->>sakurupiah_merchant_ref.eq.${invoice}`)
      .order('created_at', { ascending: false })
      .limit(5);

    const orders = (data || []) as OrderRow[];
    return orders[0] || null;
  });
};

const findBalanceTransactionByInvoice = async (supabase: ReturnType<typeof createServiceRoleSupabase>, invoice: string): Promise<BalanceTransactionRow | null> => {
  const key = `balance-by-invoice:${invoice}`;
  return withInFlight(key, async () => {
    const { data } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .or(`reference_id.eq.${invoice},metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${invoice},metadata->>sakurupiah_invoice.eq.${invoice},metadata->>sakurupiah_trx_id.eq.${invoice},metadata->>sakurupiah_merchant_ref.eq.${invoice}`)
      .order('created_at', { ascending: false })
      .limit(5);

    const txs = (data || []) as BalanceTransactionRow[];
    return txs[0] || null;
  });
};

const findOrderByIdWithProduct = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  orderId: string
): Promise<{ order: OrderRow | null; product: ProductRow | null; error: unknown }> => {
  const { data: orderData, error } = await supabase.from('orders').select('*').eq('id', orderId).single();
  if (error || !orderData) {
    return { order: null, product: null, error };
  }

  const order = orderData as OrderRow;
  const productId = getString(order.product_id) || getString(toObject(order.metadata).product_id);
  const product = productId ? await getProductCached(supabase, productId) : null;
  return {
    order: {
      ...order,
      products: product
    },
    product,
    error: null
  };
};

const allocateAccountsForOrder = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  params: {
    orderId: string;
    productId: string;
    variantId: string | null;
    quantity: number;
    reservedAccountIds?: string[];
    allowReservedConfirmation?: boolean;
    pathLabel: string;
  }
): Promise<AccountDetail[]> => {
  const { orderId, productId, variantId, quantity, reservedAccountIds = [], allowReservedConfirmation = false, pathLabel } = params;

  const accountDetails: AccountDetail[] = [];

  const { data: existingAccounts, error: existingError } = await supabase
    .from('product_accounts')
    .select('id, email, password, notes')
    .eq('order_id', orderId)
    .eq('status', 'used');

  if (!existingError && existingAccounts && existingAccounts.length > 0) {
    for (const account of existingAccounts) {
      accountDetails.push({
        email: account.email,
        password: account.password,
        notes: account.notes || null
      });
    }
    logger.dev(`[AutoProcess-${pathLabel}] Using existing assigned accounts:`, accountDetails.length);
    return accountDetails;
  }

  if (allowReservedConfirmation && reservedAccountIds.length >= quantity) {
    const reservedResult = await stockReservationService.confirmReservation(reservedAccountIds, orderId);
    if (reservedResult.success) {
      const { data: confirmedAccounts } = await supabase
        .from('product_accounts')
        .select('id, email, password, notes')
        .in('id', reservedAccountIds)
        .eq('order_id', orderId)
        .eq('status', 'used');

      if (confirmedAccounts && confirmedAccounts.length > 0) {
        for (const account of confirmedAccounts) {
          accountDetails.push({
            email: account.email,
            password: account.password,
            notes: account.notes || null
          });
        }
        logger.dev(`[AutoProcess-${pathLabel}] Confirmed reserved accounts:`, accountDetails.length);
        return accountDetails;
      }
    } else {
      logger.warn(`[AutoProcess-${pathLabel}] Reserved account confirm failed:`, reservedResult.error);
    }
  }

  const { data: allocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
    p_product_id: productId,
    p_variant_id: variantId || null,
    p_order_id: orderId,
    p_quantity: quantity
  });

  if (allocateError) {
    logger.error(`[AutoProcess-${pathLabel}] RPC allocation failed:`, allocateError);
    const { data: raceCheckAccounts } = await supabase
      .from('product_accounts')
      .select('id, email, password, notes')
      .eq('order_id', orderId)
      .eq('status', 'used');

    if (raceCheckAccounts && raceCheckAccounts.length > 0) {
      for (const account of raceCheckAccounts) {
        accountDetails.push({
          email: account.email,
          password: account.password,
          notes: account.notes || null
        });
      }
      logger.dev(`[AutoProcess-${pathLabel}] Race recovery accounts:`, accountDetails.length);
    }

    return accountDetails;
  }

  if (allocatedAccounts && allocatedAccounts.length > 0) {
    for (const account of allocatedAccounts as Array<{ email: string; password: string }>) {
      accountDetails.push({
        email: account.email,
        password: account.password,
        notes: null
      });
    }
  }

  logger.dev(`[AutoProcess-${pathLabel}] RPC allocated accounts:`, accountDetails.length);
  return accountDetails;
};

const markOrderMetadata = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  orderId: string,
  baseMeta: JsonMap,
  patch: JsonMap,
  status?: string
) => {
  const { data: latestOrderForMeta } = await supabase.from('orders').select('metadata').eq('id', orderId).single();
  const latestMeta = mergeMetadata(baseMeta, toObject(latestOrderForMeta?.metadata), patch);

  const payload: { metadata: JsonMap; status?: string; updated_at?: string } = {
    metadata: latestMeta
  };

  if (status) {
    payload.status = status;
    payload.updated_at = nowIso();
  }

  await supabase
    .from('orders')
    .update(payload)
    .eq('id', orderId);
};

const notifyDeliveryApi = async (payload: JsonMap): Promise<boolean> => {
  const response = await fetch(getInternalApiUrl('/api/telegram/notify-product-delivery'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (response.ok) {
    return true;
  }

  const errorData = await response.text().catch(() => 'Unknown');
  logger.error('[AutoProcess] notify-product-delivery failed:', errorData);
  return false;
};

const sendTelegramFallback = async (botToken: string, chatId: string, message: string): Promise<boolean> => {
  const url = `https:${'//'}api.telegram.org/bot${botToken}/sendMessage`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: 'Markdown'
    })
  });

  return response.ok;
};

const trackOrderProcessedUsage = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  storeId: string,
  orderId: string,
  productName: string,
  amount: number
) => {
  try {
    const store = await getStoreCached(supabase, storeId);
    const token = getString(store?.bot_token);
    if (!token) {
      return;
    }

    const bot = await getBotByTokenCached(supabase, token);
    if (!bot?.id || !bot.user_id) {
      return;
    }

    const profile = await getProfileByUserIdCached(supabase, bot.user_id);
    if (!profile?.id) {
      return;
    }

    await fetch(getInternalApiUrl('/api/bot-usage/track'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bot_id: bot.id,
        user_id: profile.id,
        usage_type: 'order_processed',
        quantity: 1,
        metadata: {
          order_id: orderId,
          product_name: productName,
          payment_method: 'qris',
          amount,
          auto_processed: true
        }
      })
    });
  } catch (error) {
    logger.warn('[AutoProcess] Failed to track order usage:', error);
  }
};

const processTopUp = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: BalanceTransactionRow
) => {
  const { data: claimedTx, error: claimError } = await supabase
    .from('customer_balance_transactions')
    .update({
      status: 'completed',
      metadata: {
        ...toObject(transaction.metadata),
        auto_processed: true,
        processed_at: nowIso(),
        processed_by: 'process-completion-topup'
      }
    })
    .eq('id', transaction.id)
    .eq('status', 'pending')
    .select()
    .maybeSingle();

  if (claimError || !claimedTx) {
    return NextResponse.json({
      success: true,
      message: 'Top-up already processed',
      alreadyProcessed: true
    });
  }

  const topupAmount = Math.abs(transaction.amount);
  const customerId = getString(transaction.customer_id);

  const { error: rpcError } = await supabase.rpc('process_topup_payment', {
    p_transaction_id: transaction.id,
    p_customer_id: customerId,
    p_amount: topupAmount
  });

  if (rpcError) {
    await supabase
      .from('customer_balance_transactions')
      .update({ status: 'pending', metadata: transaction.metadata })
      .eq('id', transaction.id);

    return NextResponse.json({ success: false, error: 'Failed to process top-up' }, { status: 500 });
  }

  try {
    if (customerId) {
      const telegramId = await getCustomerTelegramCached(supabase, customerId);
      const storeId = getString(transaction.store_id);
      if (telegramId && storeId) {
        const store = await getStoreCached(supabase, storeId);
        const botToken = getString(store?.bot_token);
        if (botToken) {
          const { Telegraf } = await import('telegraf');
          const bot = new Telegraf(botToken);
          const formattedAmount = new Intl.NumberFormat('id-ID').format(topupAmount);
          await bot.telegram.sendMessage(
            telegramId,
            `Top-up berhasil. Saldo Anda telah bertambah Rp ${formattedAmount}.`,
            { parse_mode: 'HTML' }
          ).catch(() => undefined);
        }
      }
    }
  } catch (error) {
    logger.error('[AutoProcess] Top-up notification error:', error);
  }

  return NextResponse.json({
    success: true,
    message: 'Top-up processed successfully',
    amount: topupAmount
  });
};

const processSubscriptionPayment = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: BalanceTransactionRow,
  invoice: string
) => {
  const { data: subClaimedTx, error: subClaimError } = await supabase
    .from('customer_balance_transactions')
    .update({
      status: 'completed',
      metadata: {
        ...toObject(transaction.metadata),
        auto_processed: true,
        processed_at: nowIso(),
        processed_by: 'process-completion-subscription'
      }
    })
    .eq('id', transaction.id)
    .eq('status', 'pending')
    .select()
    .maybeSingle();

  if (subClaimError || !subClaimedTx) {
    return NextResponse.json({
      success: true,
      message: 'Subscription already processed',
      alreadyProcessed: true
    });
  }

  const txMeta = toObject(transaction.metadata);
  const subUserId = getString(txMeta.user_id);
  const subPlanSlug = getString(txMeta.plan_slug) || getString(txMeta.planSlug);
  const subAmount = Math.abs(transaction.amount);

  if (!subUserId || !subPlanSlug) {
    await supabase
      .from('customer_balance_transactions')
      .update({ status: 'pending', metadata: transaction.metadata })
      .eq('id', transaction.id);

    return NextResponse.json({ success: false, error: 'Missing subscription metadata (user_id or plan_slug)' }, { status: 400 });
  }

  const activateRes = await fetch(getInternalApiUrl('/api/subscription/activate-payment'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: subUserId,
      planSlug: subPlanSlug,
      transactionId: transaction.id,
      invoice,
      amount: subAmount
    })
  });

  const activateResult = await activateRes.json().catch(() => ({}));

  if (!activateRes.ok) {
    await supabase
      .from('customer_balance_transactions')
      .update({ status: 'pending', metadata: transaction.metadata })
      .eq('id', transaction.id);
  }

  return NextResponse.json({
    success: activateRes.ok,
    message: activateRes.ok ? 'Subscription activated' : 'Subscription activation failed',
    details: activateResult
  });
};

const processOrderPath1 = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  order: OrderRow,
  paymentStatus: string
) => {
  const orderMeta = toObject(order.metadata);

  const { data: claimed, error: claimError } = await supabase
    .from('orders')
    .update({
      payment_status: 'paid',
      status: 'confirmed',
      updated_at: nowIso(),
      metadata: {
        ...orderMeta,
        payment_status: 'paid',
        completed_at: nowIso(),
        claimed_by: 'process_completion'
      }
    })
    .eq('id', order.id)
    .eq('payment_status', 'pending')
    .select('id')
    .maybeSingle();

  if (claimError) {
    logger.warn('[AutoProcess] Path1 claim error:', claimError);
  }

  if (!claimed) {
    const { data: currentOrder } = await supabase.from('orders').select('*').eq('id', order.id).single();
    const currentMeta = toObject(currentOrder?.metadata);
    const isStuckOrder =
      currentOrder?.payment_status === 'paid' &&
      currentOrder?.status === 'confirmed' &&
      currentMeta.webhook_processed !== true &&
      currentMeta.notification_sent !== true;

    if (!isStuckOrder) {
      return NextResponse.json({
        success: true,
        message: 'Order already processed by another process',
        order_id: order.id,
        was_processed: true,
        skipped_reason: 'already_claimed'
      });
    }
  }

  const { data: freshOrder } = await supabase.from('orders').select('*').eq('id', order.id).single();
  const liveOrder = (freshOrder || order) as OrderRow;
  const freshMeta = toObject(liveOrder.metadata);

  if (freshMeta.webhook_processed === true && freshMeta.notification_sent === true) {
    return NextResponse.json({
      success: true,
      message: 'Order already fully processed by webhook',
      order_id: order.id,
      was_processed: true,
      skipped_reason: 'webhook_already_processed'
    });
  }

  if (liveOrder.payment_status === 'completed' || liveOrder.payment_status === 'paid') {
    if (freshMeta.notification_sent !== true) {
      const productId = getString(toObject(liveOrder.metadata).product_id) || getString(liveOrder.product_id);
      const productData = productId ? await getProductCached(supabase, productId) : null;
      const resendOrderItems = await fetchOrderItems(supabase, liveOrder.id);
      const resendQuantity = resendOrderItems[0]?.quantity || toPositiveInteger(toObject(liveOrder.metadata).quantity, 1);

      const resendAccountDetailsList: AccountDetail[] = [];
      if (productData?.product_type === 'digital') {
        const { data: assignedAccounts } = await supabase
          .from('product_accounts')
          .select('email, password, notes')
          .eq('order_id', liveOrder.id)
          .eq('status', 'used');

        if (assignedAccounts && assignedAccounts.length > 0) {
          for (const acc of assignedAccounts) {
            resendAccountDetailsList.push({
              email: acc.email,
              password: acc.password,
              notes: acc.notes || null
            });
          }
        }
      }

      await supabase.from('orders').update({
        metadata: {
          ...freshMeta,
          notification_sent: true,
          notification_sent_at: nowIso(),
          notification_sent_by: 'process_completion_resend'
        }
      }).eq('id', liveOrder.id);

      await notifyDeliveryApi({
        telegram_user_id: liveOrder.telegram_user_id,
        order_id: liveOrder.id,
        product_name: productData?.name || 'Unknown Product',
        quantity: resendQuantity,
        total_amount: liveOrder.total_amount,
        account_details_list: resendAccountDetailsList
      });

      return NextResponse.json({
        success: true,
        message: 'Order already processed, notification resent',
        order_id: liveOrder.id,
        was_processed: true
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Order already processed and notified',
      order_id: liveOrder.id,
      was_processed: true
    });
  }

  const { error: updateError } = await supabase
    .from('orders')
    .update({
      payment_status: 'paid',
      status: 'confirmed',
      updated_at: nowIso()
    })
    .eq('id', liveOrder.id);

  if (updateError) {
    return NextResponse.json({ success: false, error: 'Failed to process order' }, { status: 500 });
  }

  CacheInvalidation.invalidateProductsList().catch(() => undefined);

  if (liveOrder.store_id && liveOrder.total_amount) {
    calculateAndRecordPlatformFee(supabase, {
      orderId: liveOrder.id,
      storeId: liveOrder.store_id,
      orderAmount: liveOrder.total_amount
    }).catch(err => logger.error('[AutoProcess] Platform fee error:', err));
  }

  const orderItems = await fetchOrderItems(supabase, liveOrder.id);
  const firstItem = orderItems[0] || null;

  const variantId = getVariantId(liveOrder, null);
  const productId = getString(firstItem?.product_id);
  const productData = productId ? await getProductCached(supabase, productId) : null;

  const quantity = toPositiveInteger(firstItem?.quantity, 1);
  const accountDetailsList: AccountDetail[] = [];
  if (productData?.product_type === 'digital') {
    const reservedAccountIds = getReservedAccountIds(liveOrder.metadata);
    const allocated = await allocateAccountsForOrder(supabase, {
      orderId: liveOrder.id,
      productId: productData.id,
      variantId,
      quantity,
      reservedAccountIds,
      allowReservedConfirmation: true,
      pathLabel: 'Path1'
    });
    accountDetailsList.push(...allocated);
  }

  if (productData) {
    const stockResult = await decrementStockForOrder(supabase, {
      productId: productData.id,
      variantId,
      qty: quantity,
      productType: toProductType(productData.product_type),
      orderId: liveOrder.id,
      path: 'process_completion_path1'
    });

    if (!stockResult.ok) {
      logger.error('[AutoProcess] Stock decrement failed path1:', stockResult.reason);
    }
  }

  const deliveryPayload: JsonMap = {
    telegram_user_id: liveOrder.telegram_user_id,
    order_id: liveOrder.id,
    product_id: productId,
    variant_id: variantId,
    product_name: firstItem?.product_name || productData?.name || 'Product',
    quantity: firstItem?.quantity || 1,
    total_amount: liveOrder.total_amount,
    user_name: liveOrder.user_name,
    notes: liveOrder.notes || 'Order completed successfully',
    account_details_list: accountDetailsList
  };

  const notified = await notifyDeliveryApi(deliveryPayload);

  const finalStatus = productData?.product_type === 'digital' ? 'delivered' : 'confirmed';

  if (notified) {
    await markOrderMetadata(
      supabase,
      liveOrder.id,
      freshMeta,
      {
        webhook_processed: true,
        notification_sent: true,
        notification_sent_at: nowIso(),
        processed_by: 'process_completion_path1',
        gateway_status: paymentStatus
      },
      finalStatus
    );

    try {
      notifyOwnerNewOrder({
        order_id: liveOrder.id,
        customer_telegram_id: String(liveOrder.telegram_user_id || ''),
        customer_name: liveOrder.user_name || undefined,
        product_name: firstItem?.product_name || productData?.name || 'Product',
        variant_name: firstItem?.variant_name || null,
        quantity,
        payment_method: liveOrder.payment_method || 'qris',
        total_amount: liveOrder.total_amount || 0,
        order_status: finalStatus,
        created_at: liveOrder.created_at || nowIso()
      }).catch(err => logger.warn('[AutoProcess] Owner notification path1 error:', err));
    } catch (error) {
      logger.warn('[AutoProcess] Owner notification path1 failure:', error);
    }
  } else {
    try {
      if (liveOrder.telegram_user_id && accountDetailsList.length > 0) {
        await sendProductDeliveryNotification({
          telegram_user_id: String(liveOrder.telegram_user_id),
          order_id: liveOrder.id,
          product_name: firstItem?.product_name || productData?.name || 'Product',
          quantity,
          total_amount: liveOrder.total_amount || 0,
          account_details: accountDetailsList[0]
        });

        await markOrderMetadata(
          supabase,
          liveOrder.id,
          freshMeta,
          {
            webhook_processed: true,
            notification_sent: true,
            notification_sent_at: nowIso(),
            notification_method: 'direct_fallback',
            processed_by: 'process_completion_path1',
            gateway_status: paymentStatus
          },
          finalStatus
        );
      } else {
        throw new Error('Missing telegram_user_id or account details for direct fallback');
      }
    } catch (error) {
      logger.error('[AutoProcess] Direct fallback path1 failed:', error);
      await markOrderMetadata(supabase, liveOrder.id, freshMeta, {
        webhook_processed: true,
        notification_sent: false,
        notification_failed_at: nowIso(),
        processed_by: 'process_completion_path1',
        gateway_status: paymentStatus
      });
    }
  }

  try {
    const { data: relatedTxn } = await supabase
      .from('customer_balance_transactions')
      .select('id, metadata')
      .eq('metadata->>order_id', liveOrder.id)
      .eq('reference_type', 'order')
      .maybeSingle();

    if (relatedTxn) {
      await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...toObject(relatedTxn.metadata),
            payment_status: 'completed',
            processed_by: 'process_completion_path1',
            processed_at: nowIso()
          }
        })
        .eq('id', relatedTxn.id);
    }
  } catch (error) {
    logger.warn('[AutoProcess] Failed to update transaction metadata path1:', error);
  }

  try {
    const storeId = getString(liveOrder.store_id);
    if (storeId) {
      const store = await getStoreCached(supabase, storeId);
      if (store?.user_id) {
        trackUserAction(store.user_id, 'transaction').catch(err => logger.warn('[AutoProcess] trackUserAction error:', err));
      }
    }
  } catch (error) {
    logger.warn('[AutoProcess] Failed to track user action path1:', error);
  }

  return NextResponse.json({
    success: true,
    message: 'Product order processed successfully',
    order_id: liveOrder.id,
    was_processed: false
  });
};

const processOrderPath2 = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  txOrder: OrderRow,
  transaction: BalanceTransactionRow,
  paymentStatus: string
) => {
  const txOrderMeta = toObject(txOrder.metadata);

  const { data: path2Claimed, error: path2ClaimError } = await supabase
    .from('orders')
    .update({
      status: 'confirmed',
      payment_status: 'paid',
      updated_at: nowIso(),
      metadata: {
        ...txOrderMeta,
        payment_completed_at: nowIso(),
        auto_processed: true,
        sekalipay_status: paymentStatus,
        claimed_by: 'process_completion_path2'
      }
    })
    .eq('id', txOrder.id)
    .eq('payment_status', 'pending')
    .select('id')
    .maybeSingle();

  if (path2ClaimError) {
    logger.warn('[AutoProcess] Path2 claim error:', path2ClaimError);
  }

  if (!path2Claimed) {
    return NextResponse.json({
      success: true,
      message: 'Order already processed by another process',
      order_id: txOrder.id,
      was_processed: true,
      skipped_reason: 'already_claimed_path2'
    });
  }

  if (txOrder.store_id && transaction.amount) {
    calculateAndRecordPlatformFee(supabase, {
      orderId: txOrder.id,
      storeId: txOrder.store_id,
      orderAmount: transaction.amount
    }).catch(err => logger.error('[AutoProcess] Platform fee path2 error:', err));
  }

  await trackOrderProcessedUsage(
    supabase,
    String(txOrder.store_id || ''),
    txOrder.id,
    txOrder.products?.name || 'Unknown Product',
    transaction.amount
  );

  const product = txOrder.products;
  const txMeta = toObject(transaction.metadata);
  const quantity = toPositiveInteger(txMeta.quantity, 1);
  const variantId = getVariantId(txOrder, transaction);

  let resolvedTelegramUserId = getString(txOrder.telegram_user_id) || getString(txMeta.telegram_user_id);
  const customerId = getString(transaction.customer_id);
  if (!resolvedTelegramUserId && customerId) {
    resolvedTelegramUserId = await getCustomerTelegramCached(supabase, customerId);
  }

  if (product) {
    const stockResult = await decrementStockForOrder(supabase, {
      productId: product.id,
      variantId,
      qty: quantity,
      productType: toProductType(product.product_type),
      orderId: txOrder.id,
      path: 'process_completion'
    });

    if (!stockResult.ok) {
      logger.error('[AutoProcess] Stock decrement failed path2:', stockResult.reason);
    }
  }

  const accountDetailsList: AccountDetail[] = [];
  if (product?.product_type === 'digital') {
    const allocated = await allocateAccountsForOrder(supabase, {
      orderId: txOrder.id,
      productId: product.id,
      variantId,
      quantity,
      pathLabel: 'Path2'
    });
    accountDetailsList.push(...allocated);
  }

  let notificationSent = false;
  const productName = product?.name || getString(txMeta.product_name) || 'Unknown Product';

  try {
    notificationSent = await notifyDeliveryApi({
      telegram_user_id: resolvedTelegramUserId,
      order_id: txOrder.id,
      variant_id: variantId,
      product_name: productName,
      quantity,
      total_amount: transaction.amount,
      account_details_list: accountDetailsList
    });

    if (!notificationSent && resolvedTelegramUserId) {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (botToken) {
        let fallbackMessage = '*PEMBELIAN BERHASIL*\n\n';
        fallbackMessage += `Produk: ${productName}\n`;
        fallbackMessage += `Jumlah: ${quantity}\n`;
        fallbackMessage += `Total: Rp ${transaction.amount.toLocaleString('id-ID')}\n`;
        fallbackMessage += `Order ID: ${txOrder.id}\n\n`;

        if (accountDetailsList.length > 0) {
          fallbackMessage += `DETAIL AKUN (${accountDetailsList.length} akun):\n`;
          accountDetailsList.forEach((acc, idx) => {
            if (accountDetailsList.length > 1) {
              fallbackMessage += `\nAkun ${idx + 1}:\n`;
            }
            fallbackMessage += `Email: \`${acc.email}\`\n`;
            fallbackMessage += `Password: \`${acc.password}\`\n`;
          });
          fallbackMessage += '\nSimpan detail akun dengan aman.\n';
        }

        notificationSent = await sendTelegramFallback(botToken, resolvedTelegramUserId, fallbackMessage);
      }
    }
  } catch (error) {
    logger.error('[AutoProcess] Notification path2 error:', error);
  }

  const finalStatus = product?.product_type === 'digital' ? 'delivered' : 'confirmed';

  if (notificationSent) {
    await markOrderMetadata(
      supabase,
      txOrder.id,
      txOrderMeta,
      {
        webhook_processed: true,
        notification_sent: true,
        notification_sent_at: nowIso(),
        payment_completed_at: nowIso(),
        auto_processed: true,
        sekalipay_status: paymentStatus,
        processed_by: 'process_completion_path2'
      },
      finalStatus
    );

    try {
      notifyOwnerNewOrder({
        order_id: txOrder.id,
        customer_telegram_id: String(resolvedTelegramUserId || ''),
        product_name: productName,
        variant_name: null,
        quantity,
        payment_method: 'qris',
        total_amount: transaction.amount || 0,
        order_status: finalStatus,
        created_at: txOrder.created_at || nowIso()
      }).catch(err => logger.warn('[AutoProcess] Owner notification path2 error:', err));
    } catch (error) {
      logger.warn('[AutoProcess] Owner notification path2 failure:', error);
    }
  } else {
    await markOrderMetadata(supabase, txOrder.id, txOrderMeta, {
      webhook_processed: true,
      notification_sent: false,
      notification_failed_at: nowIso(),
      payment_completed_at: nowIso(),
      auto_processed: true,
      sekalipay_status: paymentStatus,
      processed_by: 'process_completion_path2'
    });
  }

  try {
    await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: {
          ...txMeta,
          payment_status: 'completed',
          processed_by: 'process_completion_path2',
          processed_at: nowIso()
        }
      })
      .eq('id', transaction.id);
  } catch (error) {
    logger.warn('[AutoProcess] Failed to update transaction metadata path2:', error);
  }

  return NextResponse.json({
    success: true,
    message: 'Payment processed successfully',
    order_id: txOrder.id,
    product_name: productName,
    quantity,
    total_amount: transaction.amount,
    accounts_assigned: accountDetailsList.length,
    notification_sent: notificationSent,
    processing_completed: true
  });
};

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as PaymentRequestBody;
    const invoice = getString(body.invoice);
    const source = getString(body.source) || 'manual';
    const pollingData = toObject(body.polling_data);

    logger.dev('[AutoProcess] Processing payment completion:', {
      invoice,
      source,
      hasWebhookData: !!body.webhook_data,
      hasPollingData: !!body.polling_data,
      pollingKeys: Object.keys(pollingData)
    });

    if (!invoice) {
      return NextResponse.json({ success: false, error: 'Invoice is required' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    let gatewayStatus: GatewayStatus;
    try {
      gatewayStatus = await resolvePaymentStatus(invoice, pollingData);
    } catch (error) {
      logger.error('[AutoProcess] Gateway checks failed for invoice:', invoice, error);
      return NextResponse.json({ success: false, error: 'Failed to check payment status from any gateway' }, { status: 500 });
    }

    if (!gatewayStatus.isCompleted) {
      return NextResponse.json({
        success: false,
        message: 'Payment not completed yet',
        status: gatewayStatus.paymentStatus
      });
    }

    const directOrder = await findOrderByInvoice(supabase, invoice);
    if (directOrder) {
      return processOrderPath1(supabase, directOrder, gatewayStatus.paymentStatus);
    }

    const transaction = await findBalanceTransactionByInvoice(supabase, invoice);
    if (!transaction) {
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    const txMeta = toObject(transaction.metadata);
    const txType = getString(txMeta.transaction_type);
    const isSubscriptionFlag = getBoolean(txMeta.is_subscription) === true;

    const isProductOrder =
      transaction.reference_type === 'order' &&
      (txType === 'product_purchase' || txType === 'product_order');

    const isSubscriptionPayment =
      transaction.reference_type === 'subscription' ||
      txType === 'subscription_payment' ||
      (transaction.reference_type === 'top_up' && isSubscriptionFlag);

    const isBalanceTopUp =
      (transaction.reference_type === 'top_up' && !isSubscriptionFlag) ||
      txType === 'balance_top_up';

    if (isBalanceTopUp) {
      return processTopUp(supabase, transaction);
    }

    if (isSubscriptionPayment) {
      return processSubscriptionPayment(supabase, transaction, invoice);
    }

    if (!isProductOrder) {
      return NextResponse.json({
        success: false,
        message: 'Not a recognized transaction type'
      });
    }

    let txOrder: OrderRow | null = null;
    let orderLookupError: unknown = null;

    const orderIdFromMetadata = getString(txMeta.order_id);
    const orderIdFromReference = getString(transaction.reference_id);

    if (orderIdFromMetadata) {
      const lookup = await findOrderByIdWithProduct(supabase, orderIdFromMetadata);
      txOrder = lookup.order;
      orderLookupError = lookup.error;
    }

    if (!txOrder && orderIdFromReference) {
      const lookup = await findOrderByIdWithProduct(supabase, orderIdFromReference);
      txOrder = lookup.order;
      orderLookupError = lookup.error;
    }

    if (!txOrder) {
      logger.error('[AutoProcess] Order not found by metadata/reference ids:', {
        orderIdFromMetadata,
        orderIdFromReference,
        orderLookupError
      });
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    const txOrderMeta = toObject(txOrder.metadata);
    if (txOrder.status === 'confirmed' || txOrder.payment_status === 'paid') {
      const notificationSent = txOrderMeta.notification_sent === true;

      if (!notificationSent) {
        let product = txOrder.products || null;
        const productId = getString(txOrder.product_id) || getString(txOrderMeta.product_id);
        if (!product && productId) {
          product = await getProductCached(supabase, productId);
        }

        const delayedAccountDetailsList: AccountDetail[] = [];
        if (product?.product_type === 'digital') {
          const { data: productAccounts } = await supabase
            .from('product_accounts')
            .select('email, password, notes')
            .eq('order_id', txOrder.id)
            .eq('status', 'used');

          if (productAccounts && productAccounts.length > 0) {
            for (const acc of productAccounts) {
              delayedAccountDetailsList.push({
                email: acc.email,
                password: acc.password,
                notes: acc.notes || null
              });
            }
          }
        }

        const variantId = getVariantId(txOrder, transaction);
        const delayedQuantity = toPositiveInteger(txMeta.quantity, 1);
        const delayedTelegramUserId = getString(txOrder.telegram_user_id) || getString(txMeta.telegram_user_id);

        const notified = await notifyDeliveryApi({
          telegram_user_id: delayedTelegramUserId,
          order_id: txOrder.id,
          variant_id: variantId,
          product_name: product?.name || getString(txMeta.product_name) || 'Unknown Product',
          quantity: delayedQuantity,
          total_amount: transaction.amount,
          account_details_list: delayedAccountDetailsList
        });

        if (notified) {
          await supabase
            .from('orders')
            .update({
              metadata: {
                ...txOrderMeta,
                notification_sent: true,
                notification_sent_at: nowIso()
              }
            })
            .eq('id', txOrder.id);

          return NextResponse.json({
            success: true,
            message: 'Order already processed, notification sent',
            order_id: txOrder.id,
            notification_sent: true
          });
        }
      }

      return NextResponse.json({
        success: true,
        message: 'Order already processed',
        order_id: txOrder.id,
        notification_already_sent: notificationSent
      });
    }

    return processOrderPath2(supabase, txOrder, transaction, gatewayStatus.paymentStatus);
  } catch (error) {
    logger.error('[AutoProcess] Process completion error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
