import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type GatewayType = 'sekalipay' | 'sakurupiah';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type PendingOrder = {
  id: string;
  metadata: Record<string, unknown> | null;
};

type PendingTransaction = {
  id: string;
  status: string | null;
  reference_id: string | null;
  reference_type: string | null;
  metadata: Record<string, unknown> | null;
};

type GatewayStatusResult = {
  ok: boolean;
  paymentStatus: string;
  error?: string;
};

type DetailEntry = {
  order_id?: string;
  txn_id?: string;
  invoice?: string;
  gateway?: GatewayType;
  type?: 'balance_txn';
  status: 'skipped' | 'api_error' | 'processed' | 'processing_failed' | 'processing_error' | 'still_pending' | 'error';
  reason?: string;
  error?: string;
  payment_status?: string;
};

type CheckResults = {
  total_checked: number;
  completed_found: number;
  processed_successfully: number;
  errors: number;
  details: DetailEntry[];
};

const GATEWAY_STATUS_CACHE_TTL_MS = 10_000;
const gatewayStatusCache = new Map<string, CacheEntry<GatewayStatusResult>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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

const getMetadataString = (metadata: Record<string, unknown> | null, key: string): string | null => {
  const value = metadata?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const isAuthorized = (request: NextRequest): boolean => {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  const userAgent = request.headers.get('user-agent') || '';
  const isInternalCall = userAgent.includes('CheckPending') || userAgent.includes('PaymentPoller');

  if (!cronSecret) {
    return true;
  }

  return isInternalCall || authHeader === `Bearer ${cronSecret}`;
};

const getInvoiceForGateway = (gateway: GatewayType, metadata: Record<string, unknown> | null, fallback?: string | null) => {
  if (gateway === 'sekalipay') {
    return getMetadataString(metadata, 'sekalipay_invoice') || getMetadataString(metadata, 'sekalipay_ref_id');
  }

  return (
    getMetadataString(metadata, 'sakurupiah_invoice') ||
    getMetadataString(metadata, 'sakurupiah_trx_id') ||
    getMetadataString(metadata, 'sakurupiah_merchant_ref') ||
    fallback ||
    null
  );
};

const getGatewayStatusCached = async (gateway: GatewayType, invoice: string): Promise<GatewayStatusResult> => {
  const cacheKey = `${gateway}:${invoice}`;
  const cached = getCached(gatewayStatusCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(gatewayStatusCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    let result: GatewayStatusResult;
    if (gateway === 'sekalipay') {
      const statusResult = await getSekalipayPaymentStatus(invoice);
      if (statusResult.status && statusResult.data) {
        result = {
          ok: true,
          paymentStatus: statusResult.data?.status?.toLowerCase() || 'unknown'
        };
      } else {
        result = {
          ok: false,
          paymentStatus: 'unknown',
          error: statusResult.message || 'Sekalipay API error'
        };
      }
    } else {
      const statusResult = await getSakurupiahStatus(invoice);
      if (statusResult.success && statusResult.data) {
        result = {
          ok: true,
          paymentStatus: statusResult.data?.data?.status || statusResult.data?.status || 'unknown'
        };
      } else {
        result = {
          ok: false,
          paymentStatus: 'unknown',
          error: statusResult.error || 'Sakurupiah API error'
        };
      }
    }

    setCached(gatewayStatusCache, cacheKey, result, GATEWAY_STATUS_CACHE_TTL_MS);
    return result;
  });
};

const processCompletion = async (invoice: string, source: string, paymentStatus: string) => {
  const response = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'CheckPending/1.0' },
    body: JSON.stringify({ invoice, source, polling_data: { status: paymentStatus } })
  });

  const data = await response.json().catch(() => ({}));
  return {
    ok: response.ok && !!data?.success,
    error: data?.error as string | undefined
  };
};

const checkPendingOrders = async (results: CheckResults, pendingOrders: PendingOrder[]) => {
  for (const order of pendingOrders) {
    try {
      results.total_checked++;

      const gateway = (getMetadataString(order.metadata, 'gateway') as GatewayType | null) || 'sakurupiah';
      const invoice = getInvoiceForGateway(gateway, order.metadata);
      if (!invoice) {
        results.details.push({ order_id: order.id, status: 'skipped', reason: `No ${gateway === 'sekalipay' ? 'Sekalipay' : 'Sakurupiah'} invoice` });
        continue;
      }

      const gatewayStatus = await getGatewayStatusCached(gateway, invoice);
      if (!gatewayStatus.ok) {
        results.errors++;
        results.details.push({ order_id: order.id, invoice, gateway, status: 'api_error', error: gatewayStatus.error });
        continue;
      }

      if (isPaymentCompleted(gatewayStatus.paymentStatus)) {
        results.completed_found++;
        try {
          const processResult = await processCompletion(invoice, 'check_pending', gatewayStatus.paymentStatus);
          if (processResult.ok) {
            results.processed_successfully++;
            results.details.push({ order_id: order.id, invoice, gateway, status: 'processed' });
          } else {
            results.errors++;
            results.details.push({ order_id: order.id, invoice, gateway, status: 'processing_failed', error: processResult.error });
          }
        } catch (error) {
          results.errors++;
          results.details.push({
            order_id: order.id,
            invoice,
            gateway,
            status: 'processing_error',
            error: error instanceof Error ? error.message : 'Unknown'
          });
        }
      } else {
        results.details.push({
          order_id: order.id,
          invoice,
          gateway,
          status: 'still_pending',
          payment_status: gatewayStatus.paymentStatus
        });
      }

      await sleep(100);
    } catch (error) {
      results.errors++;
      results.details.push({ order_id: order.id, status: 'error', error: error instanceof Error ? error.message : 'Unknown' });
    }
  }
};

const checkPendingTransactions = async (results: CheckResults, pendingTransactions: PendingTransaction[]) => {
  for (const txn of pendingTransactions) {
    if (isPaymentCompleted(getMetadataString(txn.metadata, 'payment_status') || '')) {
      continue;
    }

    try {
      results.total_checked++;

      const gateway = (getMetadataString(txn.metadata, 'gateway') as GatewayType | null) || 'sakurupiah';
      const invoice = getInvoiceForGateway(gateway, txn.metadata, txn.reference_id);
      if (!invoice) {
        results.details.push({ txn_id: txn.id, type: 'balance_txn', status: 'skipped', reason: 'No invoice found' });
        continue;
      }

      const gatewayStatus = await getGatewayStatusCached(gateway, invoice);
      if (!gatewayStatus.ok) {
        results.errors++;
        results.details.push({ txn_id: txn.id, invoice, gateway, type: 'balance_txn', status: 'api_error', error: gatewayStatus.error });
        continue;
      }

      if (isPaymentCompleted(gatewayStatus.paymentStatus)) {
        results.completed_found++;
        try {
          const processResult = await processCompletion(invoice, 'check_pending_txn', gatewayStatus.paymentStatus);
          if (processResult.ok) {
            results.processed_successfully++;
            results.details.push({ txn_id: txn.id, invoice, gateway, type: 'balance_txn', status: 'processed' });
          } else {
            results.errors++;
            results.details.push({ txn_id: txn.id, invoice, gateway, type: 'balance_txn', status: 'processing_failed', error: processResult.error });
          }
        } catch (error) {
          results.errors++;
          results.details.push({
            txn_id: txn.id,
            invoice,
            type: 'balance_txn',
            status: 'processing_error',
            error: error instanceof Error ? error.message : 'Unknown'
          });
        }
      } else {
        results.details.push({
          txn_id: txn.id,
          invoice,
          gateway,
          type: 'balance_txn',
          status: 'still_pending',
          payment_status: gatewayStatus.paymentStatus
        });
      }

      await sleep(100);
    } catch (error) {
      results.errors++;
      results.details.push({ txn_id: txn.id, type: 'balance_txn', status: 'error', error: error instanceof Error ? error.message : 'Unknown' });
    }
  }
};

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    logger.dev('[CheckPending] Starting unified pending payment check');

    const supabase = createServiceRoleSupabase();
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

    const { data: pendingOrders, error: ordersError } = await supabase
      .from('orders')
      .select('*')
      .eq('payment_status', 'pending')
      .gte('created_at', threeHoursAgo)
      .order('created_at', { ascending: false })
      .limit(50);

    if (ordersError) {
      logger.error('[CheckPending] Database error:', ordersError);
      return NextResponse.json({ success: false, error: 'Database error' }, { status: 500 });
    }

    const results: CheckResults = {
      total_checked: 0,
      completed_found: 0,
      processed_successfully: 0,
      errors: 0,
      details: []
    };

    await checkPendingOrders(results, (pendingOrders || []) as PendingOrder[]);

    try {
      const { data: pendingTransactions, error: txError } = await supabase
        .from('customer_balance_transactions')
        .select('*')
        .eq('status', 'pending')
        .in('reference_type', ['top_up', 'subscription'])
        .gte('created_at', threeHoursAgo)
        .order('created_at', { ascending: false })
        .limit(30);

      if (!txError && pendingTransactions && pendingTransactions.length > 0) {
        await checkPendingTransactions(results, pendingTransactions as PendingTransaction[]);
      }
    } catch (txCheckError) {
      logger.warn('[CheckPending] Balance transaction check error:', txCheckError);
    }

    logger.dev('[CheckPending] Full check completed:', results);

    return NextResponse.json({
      success: true,
      message: 'Pending payment check completed',
      results,
      checked_at: new Date().toISOString()
    });
  } catch (error) {
    logger.error('[CheckPending] Fatal error:', error);
    return NextResponse.json({
      success: false,
      error: 'Check pending failed',
      message: error instanceof Error ? error.message : 'Unknown'
    }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return POST(request);
}
