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
  sekalipay_ref_id?: string;
  payment_status?: string;
};

type BalanceTransaction = {
  id: string;
  telegram_user_id: number;
  amount: number;
  reference_id: string | null;
  metadata: TransactionMetadata | null;
};

type SekalipayStatusData = {
  status?: string;
};

type SekalipayStatusResult = {
  status: boolean;
  message?: string;
  data?: SekalipayStatusData;
};

const TRANSACTION_CACHE_TTL_MS = 20_000;
const GATEWAY_STATUS_CACHE_TTL_MS = 10_000;

const transactionCache = new Map<string, CacheEntry<BalanceTransaction | null>>();
const gatewayStatusCache = new Map<string, CacheEntry<SekalipayStatusResult>>();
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
      .or(`metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${invoice}`);

    if (error) {
      logger.error('[ProductStatus-Sekalipay] Database error:', error);
      throw new Error('Database error');
    }

    const transaction = (transactions && transactions.length > 0 ? transactions[0] : null) as BalanceTransaction | null;
    setCached(transactionCache, cacheKey, transaction, TRANSACTION_CACHE_TTL_MS);
    return transaction;
  });
};

const getSekalipayStatusCached = async (refId: string): Promise<SekalipayStatusResult> => {
  const cacheKey = `sekalipay:${refId}`;
  const cached = getCached(gatewayStatusCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(gatewayStatusCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const result = (await getSekalipayPaymentStatus(refId)) as SekalipayStatusResult;
    setCached(gatewayStatusCache, cacheKey, result, GATEWAY_STATUS_CACHE_TTL_MS);
    return result;
  });
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { invoice, telegram_user_id } = await request.json();

  logger.dev('[ProductStatus-Sekalipay] Checking payment status for invoice:', invoice);

  if (!invoice) {
    return NextResponse.json({ success: false, error: 'Invoice is required' }, { status: 400 });
  }

  const transaction = await getTransactionByInvoice(invoice);

  logger.dev('[ProductStatus-Sekalipay] Transaction search result:', {
    found: transaction ? 1 : 0
  });

  if (!transaction) {
    logger.error('[ProductStatus-Sekalipay] Transaction not found for invoice:', invoice);
    return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
  }

  logger.dev('[ProductStatus-Sekalipay] Found transaction:', transaction.id);

  if (telegram_user_id && transaction.telegram_user_id !== parseInt(String(telegram_user_id), 10)) {
    logger.error('[ProductStatus-Sekalipay] Transaction does not belong to provided telegram_user_id');
    return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
  }

  const refId = transaction.metadata?.sekalipay_ref_id || transaction.metadata?.sekalipay_invoice || invoice;
  const statusResult = await getSekalipayStatusCached(refId);

  if (!statusResult.status) {
    logger.error('[ProductStatus-Sekalipay] Sekalipay API error:', statusResult.message);
    return NextResponse.json({ success: false, error: 'Payment gateway error' }, { status: 500 });
  }

  const sekalipayData = statusResult.data;
  const paymentStatus = sekalipayData?.status?.toLowerCase() || 'pending';
  const isPaymentSuccess = isPaymentCompleted(paymentStatus);

  logger.dev('[ProductStatus-Sekalipay] Payment status:', paymentStatus);

  if (isPaymentSuccess && transaction.metadata?.payment_status !== 'completed') {
    logger.dev('[ProductStatus-Sekalipay] Payment confirmed, attempting automatic processing...');

    try {
      const autoProcessResponse = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice: refId, source: 'check_status_sekalipay' })
      });

      if (autoProcessResponse.ok) {
        const autoProcessData = await autoProcessResponse.json();
        logger.dev('[ProductStatus-Sekalipay] Automatic processing successful:', autoProcessData.message);

        return NextResponse.json({
          success: true,
          payment_status: 'completed',
          amount: transaction.amount,
          order_id: transaction.reference_id,
          processed: true,
          message: autoProcessData.message
        });
      }

      logger.warn('[ProductStatus-Sekalipay] Automatic processing failed:', await autoProcessResponse.text());
    } catch (processError) {
      logger.error('[ProductStatus-Sekalipay] Error during automatic processing:', processError);
    }
  }

  return NextResponse.json({
    success: true,
    payment_status: paymentStatus || 'pending',
    amount: transaction.amount,
    invoice: invoice,
    order_id: transaction.reference_id,
    sekalipay_data: sekalipayData
  });
});
