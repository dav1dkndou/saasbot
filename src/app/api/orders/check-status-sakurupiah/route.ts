import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSakurupiahTransactionStatus } from '@/lib/sakurupiah-proxy';
import { withErrorHandler } from '@/features/common';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type TransactionMetadata = {
  sakurupiah_trx_id?: string;
  sakurupiah_merchant_ref?: string;
  payment_status?: string;
};

type BalanceTransaction = {
  id: string;
  telegram_user_id: number;
  amount: number;
  reference_id: string | null;
  reference_type?: string | null;
  metadata: TransactionMetadata | null;
};

type SakurupiahStatusResult = {
  success: boolean;
  error?: string;
  status?: number;
  response_time?: number;
  data?: unknown;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRANSACTION_CACHE_TTL_MS = 20_000;
const GATEWAY_STATUS_CACHE_TTL_MS = 10_000;

const transactionCache = new Map<string, CacheEntry<BalanceTransaction | null>>();
const gatewayStatusCache = new Map<string, CacheEntry<SakurupiahStatusResult>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const extractSakurupiahStatus = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') {
    return 'pending';
  }

  const root = payload as Record<string, unknown>;
  if (typeof root.status === 'string' && root.status) {
    return root.status;
  }

  const nested = root.data;
  if (nested && typeof nested === 'object') {
    const nestedRecord = nested as Record<string, unknown>;
    if (typeof nestedRecord.status === 'string' && nestedRecord.status) {
      return nestedRecord.status;
    }
  }

  return 'pending';
};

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
    const isValidUUID = UUID_REGEX.test(invoice);
    let orCondition = `metadata->>sakurupiah_trx_id.eq.${invoice},metadata->>sakurupiah_merchant_ref.eq.${invoice}`;
    if (isValidUUID) {
      orCondition += `,reference_id.eq.${invoice}`;
    }

    logger.dev('[ProductStatus] Query condition:', {
      isValidUUID,
      orCondition: orCondition.substring(0, 100) + '...'
    });

    const { data: transactions, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .or(orCondition);

    if (error) {
      logger.error(' [ProductStatus] Database error:', error);
      throw new Error('Database error');
    }

    const transaction = (transactions && transactions.length > 0 ? transactions[0] : null) as BalanceTransaction | null;
    setCached(transactionCache, cacheKey, transaction, TRANSACTION_CACHE_TTL_MS);
    return transaction;
  });
};

const getSakurupiahStatusCached = async (invoice: string): Promise<SakurupiahStatusResult> => {
  const cacheKey = `sakurupiah:${invoice}`;
  const cached = getCached(gatewayStatusCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(gatewayStatusCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const status = (await getSakurupiahTransactionStatus(invoice)) as SakurupiahStatusResult;
    setCached(gatewayStatusCache, cacheKey, status, GATEWAY_STATUS_CACHE_TTL_MS);
    return status;
  });
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { invoice, telegram_user_id } = await request.json();

  logger.dev('[ProductStatus] Checking payment status for invoice:', invoice);

  if (!invoice) {
    return NextResponse.json({ success: false, error: 'Invoice is required' }, { status: 400 });
  }

  logger.dev('[ProductStatus] Searching for transaction with invoice:', invoice);
  const transaction = await getTransactionByInvoice(invoice);

  if (!transaction) {
    logger.error(' [ProductStatus] Transaction not found for invoice:', invoice);
    return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
  }

  logger.dev('[ProductStatus] Found transaction:', {
    id: transaction.id,
    reference_type: transaction.reference_type,
    amount: transaction.amount,
    metadata: transaction.metadata
  });

  if (telegram_user_id && transaction.telegram_user_id !== parseInt(String(telegram_user_id), 10)) {
    logger.error(' [ProductStatus] Transaction does not belong to provided telegram_user_id');
    return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
  }

  const sakurupiahResult = await getSakurupiahStatusCached(invoice);

  if (!sakurupiahResult.success) {
    logger.error(' [ProductStatus] Sakurupiah status check error:', sakurupiahResult.error);
    return NextResponse.json(
      { success: false, error: 'Payment gateway error' },
      { status: sakurupiahResult.status || 500 }
    );
  }

  const sakurupiahData = sakurupiahResult.data;
  logger.dev('[ProductStatus] Sakurupiah status response:', {
    hasData: !!sakurupiahData,
    response_time: sakurupiahResult.response_time
  });

  const paymentStatus = extractSakurupiahStatus(sakurupiahData);
  const isPaymentSuccess = paymentStatus === 'berhasil' || paymentStatus === 'success' || paymentStatus === 'completed';

  logger.dev('[ProductStatus] Payment status from Sakurupiah:', paymentStatus);
  logger.dev('[ProductStatus] Is payment successful:', isPaymentSuccess);

  if (isPaymentSuccess && transaction.metadata?.payment_status !== 'completed') {
    logger.dev('[ProductStatus] Payment confirmed, attempting automatic processing...');

    try {
      const autoProcessResponse = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          invoice: invoice
        })
      });

      if (autoProcessResponse.ok) {
        const autoProcessData = await autoProcessResponse.json();
        logger.dev('[ProductStatus] Automatic processing successful:', autoProcessData.message);

        return NextResponse.json({
          success: true,
          payment_status: 'completed',
          amount: transaction.amount,
          order_id: transaction.reference_id,
          processed: true,
          message: autoProcessData.message
        });
      }

      logger.warn('[ProductStatus] Automatic processing failed:', await autoProcessResponse.text());
    } catch (processError) {
      logger.error(' [ProductStatus] Error during automatic processing:', processError);
    }
  }

  return NextResponse.json({
    success: true,
    payment_status: paymentStatus || 'pending',
    amount: transaction.amount,
    invoice: invoice,
    order_id: transaction.reference_id,
    sakurupiah_data: sakurupiahData
  });
});
