import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type BalanceTransaction = {
  id: string;
  amount: number;
};

type SekalipayStatusData = {
  qr_link?: string | null;
  payment_link?: string | null;
  amount?: number;
  fee?: number;
  status?: string;
  expired_at?: string | null;
};

type SekalipayStatusResult = {
  status: boolean;
  message?: string;
  data?: SekalipayStatusData;
};

const TRANSACTION_CACHE_TTL_MS = 20_000;
const SEKALIPAY_STATUS_CACHE_TTL_MS = 10_000;

const transactionCache = new Map<string, CacheEntry<BalanceTransaction | null>>();
const statusCache = new Map<string, CacheEntry<SekalipayStatusResult>>();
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
  const cacheKey = `tx:${invoice}`;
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
      logger.error(' [ProductQR] Database error:', error);
      throw new Error('Database error');
    }

    const transaction = (transactions && transactions.length > 0 ? transactions[0] : null) as BalanceTransaction | null;
    setCached(transactionCache, cacheKey, transaction, TRANSACTION_CACHE_TTL_MS);
    return transaction;
  });
};

const getSekalipayStatusCached = async (invoice: string, retry = 0): Promise<SekalipayStatusResult> => {
  const cacheKey = `status:${invoice}:r${retry}`;
  const cached = getCached(statusCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(statusCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const result = (await getSekalipayPaymentStatus(invoice, retry)) as SekalipayStatusResult;
    setCached(statusCache, cacheKey, result, SEKALIPAY_STATUS_CACHE_TTL_MS);
    return result;
  });
};

export async function POST(request: NextRequest) {
  try {
    const { invoice } = await request.json();

    logger.dev('[ProductQR] Generating QR for product order invoice:', invoice);

    if (!invoice) {
      return NextResponse.json({ success: false, error: 'Invoice is required' }, { status: 400 });
    }

    logger.dev('[ProductQR] Searching for transaction with invoice:', invoice);
    const transaction = await getTransactionByInvoice(invoice);
    if (!transaction) {
      logger.error(' [ProductQR] Transaction not found for invoice:', invoice);
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    logger.dev('[ProductQR] Found transaction:', transaction.id);

    logger.dev('[ProductQR] Fetching QR from Sekalipay via proxy for invoice:', invoice);

    const qrResult = await getSekalipayStatusCached(invoice);

    if (!qrResult.status) {
      logger.error(' [ProductQR] Sekalipay QR API error via proxy:', qrResult.message);
      return NextResponse.json({ success: false, error: 'Failed to fetch QR code from payment gateway via proxy' }, { status: 500 });
    }

    const qrData = qrResult.data;
    logger.dev('[ProductQR] Sekalipay QR response via proxy:', {
      hasData: !!qrData,
      status: qrData?.status
    });

    let qrLink = qrData?.qr_link || null;
    let paymentLink = qrData?.payment_link || null;

    if (!qrLink && !paymentLink) {
      logger.dev('[ProductQR] QR not available from initial check, retrying...');
      try {
        const retryResult = await getSekalipayStatusCached(invoice, 1);
        if (retryResult?.data) {
          qrLink = retryResult.data.qr_link || null;
          paymentLink = retryResult.data.payment_link || null;
          logger.dev('[ProductQR] Retry result:', { qrLink: !!qrLink, paymentLink: !!paymentLink });
        }
      } catch (retryError) {
        logger.warn('[ProductQR] Retry failed:', retryError);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        invoice: invoice,
        qr_link: qrLink,
        payment_link: paymentLink,
        qr_code: qrLink,
        payment_url: paymentLink,
        amount: qrData?.amount || transaction.amount,
        fees: qrData?.fee || 0,
        status: qrData?.status || 'pending',
        expires_at: qrData?.expired_at || null
      }
    });
  } catch (error) {
    logger.error(' [ProductQR] Generate QR error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
