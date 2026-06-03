import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type SakurupiahStatusResult = Awaited<ReturnType<typeof getSakurupiahStatus>>;
type SekalipayStatusResult = Awaited<ReturnType<typeof getSekalipayPaymentStatus>>;

const GATEWAY_CACHE_TTL_MS = 8_000;
const sakurupiahStatusCache = new Map<string, { value: SakurupiahStatusResult; expiresAt: number }>();
const sakurupiahStatusInFlight = new Map<string, Promise<SakurupiahStatusResult>>();
const sekalipayStatusCache = new Map<string, { value: SekalipayStatusResult; expiresAt: number }>();
const sekalipayStatusInFlight = new Map<string, Promise<SekalipayStatusResult>>();

function nowMs(): number {
  return Date.now();
}

async function getSakurupiahStatusCached(reference: string): Promise<SakurupiahStatusResult> {
  const cached = sakurupiahStatusCache.get(reference);
  const ts = nowMs();
  if (cached && cached.expiresAt > ts) {
    return cached.value;
  }

  const inFlight = sakurupiahStatusInFlight.get(reference);
  if (inFlight) {
    return inFlight;
  }

  const request = getSakurupiahStatus(reference)
    .then((value) => {
      sakurupiahStatusCache.set(reference, { value, expiresAt: nowMs() + GATEWAY_CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      sakurupiahStatusInFlight.delete(reference);
    });

  sakurupiahStatusInFlight.set(reference, request);
  return request;
}

async function getSekalipayStatusCached(reference: string): Promise<SekalipayStatusResult> {
  const cached = sekalipayStatusCache.get(reference);
  const ts = nowMs();
  if (cached && cached.expiresAt > ts) {
    return cached.value;
  }

  const inFlight = sekalipayStatusInFlight.get(reference);
  if (inFlight) {
    return inFlight;
  }

  const request = getSekalipayPaymentStatus(reference)
    .then((value) => {
      sekalipayStatusCache.set(reference, { value, expiresAt: nowMs() + GATEWAY_CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      sekalipayStatusInFlight.delete(reference);
    });

  sekalipayStatusInFlight.set(reference, request);
  return request;
}

function extractSakurupiahPaymentStatus(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') {
    return undefined;
  }

  const data = payload as Record<string, unknown>;

  if (typeof data.status === 'string') {
    return data.status;
  }

  const nestedData = data.data;
  if (nestedData && typeof nestedData === 'object') {
    const nested = nestedData as Record<string, unknown>;
    if (typeof nested.status === 'string') {
      return nested.status;
    }
  }

  return undefined;
}

export async function GET(request: NextRequest) {
  try {
    logger.dev('[PaymentPoller] Starting automatic payment status check');

    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      logger.dev(' [PaymentPoller] Unauthorized cron request');
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createServiceRoleSupabase();

    const { searchParams } = new URL(request.url);
    const invoiceParam = (searchParams.get('invoice') || '').trim();
    if (invoiceParam) {
      const results: {
        total_checked: number;
        completed_found: number;
        processed_successfully: number;
        errors: number;
        details: Array<Record<string, unknown>>;
      } = { total_checked: 1, completed_found: 0, processed_successfully: 0, errors: 0, details: [] };
      let orderByInvoice;
      const { data: sakuOrder } = await supabase.from('orders').select('*').or(`metadata->>sakurupiah_invoice.eq.${invoiceParam},metadata->>sakurupiah_trx_id.eq.${invoiceParam},metadata->>sakurupiah_merchant_ref.eq.${invoiceParam}`).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (sakuOrder) {
        orderByInvoice = sakuOrder;
      } else {
        const { data: sekaliOrder } = await supabase.from('orders').select('*').or(`metadata->>sekalipay_invoice.eq.${invoiceParam},metadata->>sekalipay_ref_id.eq.${invoiceParam}`).order('created_at', { ascending: false }).limit(1).maybeSingle();
        orderByInvoice = sekaliOrder;
      }

      const gateway = orderByInvoice?.metadata?.gateway || 'sakurupiah';
      let paymentStatus = 'unknown';
      let gatewayCheckSuccess = false;

      if (gateway === 'sekalipay') {
        const refId = orderByInvoice?.metadata?.sekalipay_ref_id || invoiceParam;
        const statusResult = await getSekalipayStatusCached(refId);
        if (statusResult.status && statusResult.data) {
          paymentStatus = statusResult.data?.status?.toLowerCase() || 'unknown';
          gatewayCheckSuccess = true;
        } else {
          results.errors++;
          results.details.push({ invoice: invoiceParam, status: 'api_error', error: statusResult.message });
        }
      } else {
        const statusResult = await getSakurupiahStatusCached(invoiceParam);
        if (statusResult.success && statusResult.data) {
          paymentStatus = extractSakurupiahPaymentStatus(statusResult.data) || 'unknown';
          gatewayCheckSuccess = true;
        } else {
          results.errors++;
          results.details.push({ invoice: invoiceParam, status: 'api_error', error: statusResult.error, code: statusResult.status });
        }
      }

      if (!gatewayCheckSuccess) {
        return NextResponse.json({ success: true, message: 'Payment status check completed', results, checked_at: new Date().toISOString() });
      }

      const isCompleted = isPaymentCompleted(paymentStatus);

      if (isCompleted) {
        try {
          const resp = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'PaymentPoller-Direct/1.0' },
            body: JSON.stringify({ invoice: invoiceParam, source: 'poller_invoice' })
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.ok && data?.success) {
            results.completed_found++;
            results.processed_successfully++;
            results.details.push({ order_id: orderByInvoice?.id, invoice: invoiceParam, status: 'processed', message: data?.message });
          } else {
            results.errors++;
            results.details.push({ order_id: orderByInvoice?.id, invoice: invoiceParam, status: 'processing_failed', error: data?.error || data?.message });
          }
        } catch (e) {
          results.errors++;
          results.details.push({ order_id: orderByInvoice?.id, invoice: invoiceParam, status: 'processing_error', error: e instanceof Error ? e.message : 'Unknown error' });
        }
      } else {
        results.details.push({ order_id: orderByInvoice?.id, invoice: invoiceParam, status: 'still_pending', payment_status: paymentStatus });
      }

      return NextResponse.json({ success: true, message: 'Payment status check completed', results, checked_at: new Date().toISOString() });
    }

    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

    const { data: pendingOrders, error: ordersError } = await supabase.from('orders').select('*').eq('payment_status', 'pending').gte('created_at', threeHoursAgo).order('created_at', { ascending: false });

    if (ordersError) {
      return NextResponse.json({ success: false, error: 'Database error' }, { status: 500 });
    }

    if (!pendingOrders || pendingOrders.length === 0) {
      logger.dev(' [PaymentPoller] No pending QRIS orders found');
      return NextResponse.json({
        success: true,
        message: 'No pending orders to check',
        checked_at: new Date().toISOString()
      });
    }

    logger.dev(`[PaymentPoller] Found ${pendingOrders.length} pending orders to check`);

    const results = {
      total_checked: 0,
      completed_found: 0,
      processed_successfully: 0,
      errors: 0,
      details: [] as Array<Record<string, unknown>>
    };

    for (const order of pendingOrders) {
      try {
        results.total_checked++;

        const gateway = order.metadata?.gateway || 'sakurupiah';
        const isSekalipay = gateway === 'sekalipay';

        const invoice = isSekalipay
          ? (order.metadata?.sekalipay_invoice || order.metadata?.sekalipay_ref_id)
          : (order.metadata?.sakurupiah_invoice || order.metadata?.sakurupiah_trx_id || order.metadata?.sakurupiah_merchant_ref);

        if (!invoice) {
          logger.dev(`[PaymentPoller] Order ${order.id} has no invoice (gateway: ${gateway})`);
          results.details.push({
            order_id: order.id,
            status: 'skipped',
            reason: `No ${gateway} invoice found`
          });
          continue;
        }

        logger.dev(`[PaymentPoller] Checking ${gateway} payment status for invoice: ${invoice}`);

        let paymentStatus: string | undefined;
        let statusData: unknown;
        let checkError: string | undefined;

        if (isSekalipay) {
          const result = await getSekalipayStatusCached(invoice);
          if (!result.status || !result.data) {
            checkError = result.message || 'Sekalipay API returned error';
          } else {
            statusData = result.data;
            paymentStatus = result.data.status;
          }
        } else {
          const result = await getSakurupiahStatusCached(invoice);
          if (!result.success) {
            checkError = result.error || `Sakurupiah API error (status: ${result.status})`;
          } else {
            statusData = result.data;
            paymentStatus = extractSakurupiahPaymentStatus(result.data);
          }
        }

        if (checkError) {
          logger.error(`[PaymentPoller] ${gateway} API error for ${invoice}:`, checkError);

          results.errors++;
          results.details.push({
            order_id: order.id,
            invoice,
            gateway,
            status: 'error',
            reason: `${gateway} API error`,
            error_details: checkError
          });
          continue;
        }

        logger.dev(`[PaymentPoller] Payment status for ${invoice}: ${paymentStatus}`);

        const isCompleted = isPaymentCompleted(paymentStatus || '');
        if (isCompleted) {
          results.completed_found++;

          logger.dev(`[PaymentPoller] Payment completed for ${invoice} (${gateway}), triggering processing`);

          try {
            const processResponse = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'PaymentPoller/1.0'
              },
              body: JSON.stringify({
                invoice,
                gateway,
                source: 'polling',
                polling_data: statusData
              })
            });

            const processData = await processResponse.json();

            if (processResponse.ok && processData.success) {
              results.processed_successfully++;
              logger.dev(`[PaymentPoller] Successfully processed ${invoice}`);

              results.details.push({
                order_id: order.id,
                invoice,
                gateway,
                status: 'processed',
                message: processData.message
              });
            } else {
              results.errors++;
              logger.error(`[PaymentPoller] Processing failed for ${invoice}:`, processData);

              results.details.push({
                order_id: order.id,
                invoice,
                gateway,
                status: 'processing_failed',
                error: processData.error
              });
            }
          } catch (processError) {
            results.errors++;
            logger.error(`[PaymentPoller] Processing error for ${invoice}:`, processError);

            results.details.push({
              order_id: order.id,
              invoice,
              gateway,
              status: 'processing_error',
              error: processError instanceof Error ? processError.message : 'Unknown error'
            });
          }
        } else {
          results.details.push({
            order_id: order.id,
            invoice,
            gateway,
            status: 'still_pending',
            payment_status: paymentStatus
          });
        }

        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (orderError) {
        results.errors++;
        logger.error(`[PaymentPoller] Error checking order ${order.id}:`, orderError);

        results.details.push({
          order_id: order.id,
          status: 'error',
          error: orderError instanceof Error ? orderError.message : 'Unknown error'
        });
      }
    }

    logger.dev('[PaymentPoller] Payment check completed:', {
      total_checked: results.total_checked,
      completed_found: results.completed_found,
      processed_successfully: results.processed_successfully,
      errors: results.errors
    });

    return NextResponse.json({
      success: true,
      message: 'Payment status check completed',
      results: results,
      checked_at: new Date().toISOString()
    });
  } catch (error) {
    logger.error(' [PaymentPoller] Payment polling error:', error);

    return NextResponse.json(
      {
        error: 'Payment polling failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
