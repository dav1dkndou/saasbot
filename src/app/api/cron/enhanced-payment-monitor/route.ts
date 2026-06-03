import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { initSupabaseQueryBuilder } from '@/lib/supabase-query-builder';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';
import { withEndpointMetrics, measureSupabaseQuery } from '@/lib/observability/endpoint-metrics';
import {
  createEmptyResult,
  isOrderAlreadyProcessed,
  isWithinGracePeriod,
  fetchStuckOrders,
  callProcessCompletion,
  WEBHOOK_GRACE_PERIOD_MS
} from '@/lib/enhanced-monitor-core';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type DetailRecord = Record<string, unknown>;
type SakurupiahStatusResult = Awaited<ReturnType<typeof getSakurupiahStatus>>;
type SekalipayStatusResult = Awaited<ReturnType<typeof getSekalipayPaymentStatus>>;

const GATEWAY_STATUS_TTL_MS = 8_000;

const sakurupiahStatusCache = new Map<string, { value: SakurupiahStatusResult; expiresAt: number }>();
const sakurupiahStatusInFlight = new Map<string, Promise<SakurupiahStatusResult>>();
const sekalipayStatusCache = new Map<string, { value: SekalipayStatusResult; expiresAt: number }>();
const sekalipayStatusInFlight = new Map<string, Promise<SekalipayStatusResult>>();

function nowMs(): number {
  return Date.now();
}

function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  return !!cronSecret && authHeader === `Bearer ${cronSecret}`;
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
      sakurupiahStatusCache.set(reference, { value, expiresAt: nowMs() + GATEWAY_STATUS_TTL_MS });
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
      sekalipayStatusCache.set(reference, { value, expiresAt: nowMs() + GATEWAY_STATUS_TTL_MS });
      return value;
    })
    .finally(() => {
      sekalipayStatusInFlight.delete(reference);
    });

  sekalipayStatusInFlight.set(reference, request);
  return request;
}

type PendingOrderRow = {
  id: string;
  created_at: string;
  status: string;
  payment_status: string;
  metadata: {
    gateway?: string;
    sekalipay_invoice?: string;
    sekalipay_ref_id?: string;
    sakurupiah_trx_id?: string;
    [key: string]: unknown;
  };
};

function extractSekalipayStatus(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') {
    return undefined;
  }

  const data = payload as Record<string, unknown>;
  return typeof data.status === 'string' ? data.status.toLowerCase() : undefined;
}

function extractSakurupiahStatus(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') {
    return undefined;
  }

  const data = payload as Record<string, unknown>;

  if (typeof data.status === 'string') {
    return data.status;
  }

  const nestedData = data.data;
  if (Array.isArray(nestedData)) {
    const firstItem = nestedData[0];
    if (firstItem && typeof firstItem === 'object') {
      const first = firstItem as Record<string, unknown>;
      if (typeof first.status === 'string') {
        return first.status;
      }
    }
  } else if (nestedData && typeof nestedData === 'object') {
    const nested = nestedData as Record<string, unknown>;
    if (typeof nested.status === 'string') {
      return nested.status;
    }
  }

  return undefined;
}

export async function GET(request: NextRequest) {
  return withEndpointMetrics('api.cron.enhanced-payment-monitor.GET', async () => {
    try {
      if (!isAuthorized(request)) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }

      logger.dev('[EnhancedMonitor] Starting enhanced payment monitoring');

      const supabase = createServiceRoleSupabase();

      const { searchParams } = new URL(request.url);
      const invoiceParam = (searchParams.get('invoice') || '').trim();

      if (invoiceParam) {
        logger.dev('[EnhancedMonitor] Direct check for invoice:', invoiceParam);

        const results = {
          total_checked: 1,
          completed_found: 0,
          processed_successfully: 0,
          notifications_sent: 0,
          errors: 0,
          details: [] as DetailRecord[]
        };

        let orderByInvoice;

        const { data: sekalipayOrder } = await measureSupabaseQuery('orders', () =>
          supabase.from('orders').select('*').or(`metadata->>sekalipay_invoice.eq.${invoiceParam},metadata->>sekalipay_ref_id.eq.${invoiceParam}`).order('created_at', { ascending: false }).limit(1).maybeSingle()
        );

        if (sekalipayOrder) {
          orderByInvoice = sekalipayOrder;
        } else {
          const { data: sakurupiahOrder } = await measureSupabaseQuery('orders', () =>
            supabase.from('orders').select('*').eq('metadata->>sakurupiah_trx_id', invoiceParam).order('created_at', { ascending: false }).limit(1).maybeSingle()
          );
          orderByInvoice = sakurupiahOrder;
        }

        const gateway = orderByInvoice?.metadata?.gateway || 'sakurupiah';

        let statusResult;
        if (gateway === 'sekalipay') {
          const refId = orderByInvoice?.metadata?.sekalipay_ref_id || invoiceParam;
          statusResult = await getSekalipayStatusCached(refId);
          if (!statusResult.status) {
            results.errors++;
            results.details.push({ invoice: invoiceParam, status: 'api_error', error: statusResult.message });
            return NextResponse.json({ success: true, message: 'Enhanced payment monitoring completed', results, checked_at: new Date().toISOString() });
          }
        } else {
          statusResult = await getSakurupiahStatusCached(invoiceParam);
          if (!statusResult.success) {
            results.errors++;
            results.details.push({ invoice: invoiceParam, status: 'api_error', error: statusResult.error, code: statusResult.status });
            return NextResponse.json({ success: true, message: 'Enhanced payment monitoring completed', results, checked_at: new Date().toISOString() });
          }
        }

        const statusData = statusResult.data;
        const paymentStatus = gateway === 'sekalipay'
          ? extractSekalipayStatus(statusData) || 'unknown'
          : extractSakurupiahStatus(statusData) || 'unknown';
        const isCompleted = isPaymentCompleted(paymentStatus);


        if (isCompleted && orderByInvoice) {
          if (isOrderAlreadyProcessed(orderByInvoice)) {
            logger.dev('[EnhancedMonitor] Order already processed by webhook, skipping:', orderByInvoice.id);
            results.details.push({
              order_id: orderByInvoice.id,
              invoice: invoiceParam,
              status: 'already_processed_by_webhook',
              payment_status: paymentStatus
            });
            return NextResponse.json({ success: true, message: 'Order already processed by webhook', results, checked_at: new Date().toISOString() });
          }

          const orderAge = Date.now() - new Date(orderByInvoice.created_at).getTime();

          if (isWithinGracePeriod(orderByInvoice)) {
            logger.dev(`[EnhancedMonitor] Grace period active (${Math.round(orderAge / 1000)}s < 60s), waiting for webhook:`, orderByInvoice.id);

            await measureSupabaseQuery('orders', () =>
              supabase
                .from('orders')
                .update({
                  updated_at: new Date().toISOString(),
                  metadata: {
                    ...orderByInvoice.metadata,
                    payment_detected_at: new Date().toISOString(),
                    payment_detected_by: 'enhanced_monitor',
                    enhanced_monitor: true
                  }
                })
                .eq('id', orderByInvoice.id)
            );

            results.completed_found++;
            results.details.push({
              order_id: orderByInvoice.id,
              invoice: invoiceParam,
              status: 'paid_waiting_webhook',
              payment_status: paymentStatus,
              order_age_seconds: Math.round(orderAge / 1000),
              grace_period_remaining_seconds: Math.round((WEBHOOK_GRACE_PERIOD_MS - orderAge) / 1000)
            });
            return NextResponse.json({
              success: true,
              message: 'Payment detected, waiting for webhook to process',
              results,
              checked_at: new Date().toISOString()
            });
          }

          logger.dev(`[EnhancedMonitor] Grace period expired (${Math.round(orderAge / 1000)}s >= 60s), processing as fallback:`, orderByInvoice.id);

          try {
            const needsProcessing = orderByInvoice.payment_status === 'pending' ||
              (orderByInvoice.payment_status === 'paid' && !orderByInvoice.metadata?.webhook_processed);

            if (!needsProcessing) {
              logger.dev(' [EnhancedMonitor] Order already fully processed, skipping fallback:', orderByInvoice.id);
              results.details.push({ order_id: orderByInvoice.id, invoice: invoiceParam, status: 'already_processed', payment_status: paymentStatus });
              return NextResponse.json({ success: true, message: 'Order already processed', results, checked_at: new Date().toISOString() });
            }

            try {
              logger.dev('[EnhancedMonitor] FALLBACK: Calling process-completion for order:', orderByInvoice.id);

              const completionResponse = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  invoice: invoiceParam,
                  source: 'enhanced_monitor_fallback',
                  polling_data: statusData
                })
              });

              if (completionResponse.ok) {
                const completionData = await completionResponse.json();
                logger.dev('[EnhancedMonitor] FALLBACK: Product delivery processed:', completionData);
                results.notifications_sent++;
              } else {
                const errorText = await completionResponse.text();
                logger.error(' [EnhancedMonitor] FALLBACK: Failed to process delivery:', errorText);
              }
            } catch (notifError) {
              logger.error(' [EnhancedMonitor] FALLBACK: Delivery notification error:', notifError);
            }

            results.completed_found++;
            results.processed_successfully++;
            results.details.push({ order_id: orderByInvoice.id, invoice: invoiceParam, status: 'processed_fallback', payment_status: paymentStatus });
          } catch (err) {
            results.errors++;
            results.details.push({ order_id: orderByInvoice.id, invoice: invoiceParam, status: 'processing_error', error: err instanceof Error ? err.message : 'Unknown error' });
          }
        } else if (isCompleted && !orderByInvoice) {
          try {
            const resp = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ invoice: invoiceParam, source: 'enhanced_monitor_invoice' })
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && data?.success) {
              results.completed_found++;
              results.processed_successfully++;
              results.details.push({ invoice: invoiceParam, status: 'processed', payment_status: paymentStatus });
            } else {
              results.errors++;
              results.details.push({ invoice: invoiceParam, status: 'processing_failed', error: data?.error || data?.message });
            }
          } catch (e) {
            results.errors++;
            results.details.push({ invoice: invoiceParam, status: 'processing_error', error: e instanceof Error ? e.message : 'Unknown error' });
          }
        } else {
          results.details.push({ invoice: invoiceParam, status: 'still_pending', payment_status: paymentStatus });
        }

        return NextResponse.json({ success: true, message: 'Enhanced payment monitoring completed', results, checked_at: new Date().toISOString() });
      }

      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

      const qb = initSupabaseQueryBuilder();
      const { data: pendingOrdersRaw, error: ordersError } = await measureSupabaseQuery('orders', () =>
        qb.getRecentPendingGatewayOrders(twoHoursAgo)
      );
      const pendingOrders = (pendingOrdersRaw || []) as PendingOrderRow[];

      if (ordersError) {
        logger.error(' [EnhancedMonitor] Database error:', ordersError);
        return NextResponse.json({ success: false, error: 'Database error' }, { status: 500 });
      }

      const stuckOrders = await fetchStuckOrders();

      if (stuckOrders && stuckOrders.length > 0) {
        logger.dev(` [EnhancedMonitor] Found ${stuckOrders.length} stuck orders (paid but not delivered >5min)`);

        for (const stuck of stuckOrders) {
          if (isOrderAlreadyProcessed(stuck)) continue;

          const invoice = stuck.metadata?.sekalipay_invoice || stuck.metadata?.sakurupiah_trx_id;
          logger.dev(` [EnhancedMonitor] Recovery: retrying delivery for stuck order ${stuck.id} (invoice: ${invoice})`);

          try {
            const recoveryResult = await callProcessCompletion(invoice, 'enhanced_monitor_recovery');
            logger.dev(`[EnhancedMonitor] Recovery result for ${stuck.id}:`, recoveryResult.success ? 'SUCCESS' : 'FAILED');
          } catch (recErr) {
            logger.error(`[EnhancedMonitor] Recovery error for ${stuck.id}:`, recErr);
          }
        }
      }

      logger.dev(`[EnhancedMonitor] Found ${pendingOrders?.length || 0} pending orders`);

      const results = createEmptyResult();

      if (!pendingOrders || pendingOrders.length === 0) {
        logger.dev('[EnhancedMonitor] No pending orders to check');
        return NextResponse.json({
          success: true,
          message: 'No pending orders found',
          results: results,
          checked_at: new Date().toISOString()
        });
      }

      for (const order of pendingOrders) {
        try {
          results.total_checked++;

          const gateway = String(order.metadata?.gateway || 'sakurupiah');
          const invoice = gateway === 'sekalipay' ? String(order.metadata?.sekalipay_invoice || '') : String(order.metadata?.sakurupiah_trx_id || '');

          if (!invoice) {
            logger.dev(` [EnhancedMonitor] No ${gateway} invoice found for order ${order.id}`);
            results.details.push({
              order_id: order.id,
              status: 'no_invoice',
              reason: `Missing ${gateway} invoice in metadata`
            });
            continue;
          }

          logger.dev(`[EnhancedMonitor] Checking payment status for ${gateway} invoice: ${invoice}`);

          let statusResult;
          if (gateway === 'sekalipay') {
            const refId = String(order.metadata?.sekalipay_ref_id || invoice);
            statusResult = await getSekalipayStatusCached(refId);
            if (!statusResult.status) {
              logger.error(` [EnhancedMonitor] Sekalipay API error for ${invoice}:`, statusResult.message);
              results.errors++;
              results.details.push({
                order_id: order.id,
                invoice: invoice,
                status: 'api_error',
                reason: `Sekalipay API error`,
                error_details: statusResult.message
              });
              continue;
            }
          } else {
            statusResult = await getSakurupiahStatusCached(invoice);
            if (!statusResult.success) {
              logger.error(` [EnhancedMonitor] Sakurupiah API error for ${invoice}:`, statusResult.error);
              results.errors++;
              results.details.push({
                order_id: order.id,
                invoice: invoice,
                status: 'api_error',
                reason: `Sakurupiah API error: ${statusResult.status}`,
                error_details: statusResult.error
              });
              continue;
            }
          }

          const statusData = statusResult.data;
          const paymentStatus = gateway === 'sekalipay'
            ? extractSekalipayStatus(statusData) || 'unknown'
            : extractSakurupiahStatus(statusData) || 'unknown';

          logger.dev(`[EnhancedMonitor] Payment status for ${invoice}: ${paymentStatus}`);

          if (isPaymentCompleted(paymentStatus)) {
            results.completed_found++;

            const batchOrderAge = Date.now() - new Date(order.created_at).getTime();
            const BATCH_GRACE_PERIOD_MS = 60_000;

            if (order.metadata?.webhook_processed === true || order.metadata?.notification_sent === true || order.status === 'delivered') {
              logger.dev(` [EnhancedMonitor] Order ${order.id} already processed by webhook, skipping`);
              results.details.push({ order_id: order.id, invoice, status: 'already_processed_by_webhook', payment_status: paymentStatus });
              continue;
            }

            if (batchOrderAge < BATCH_GRACE_PERIOD_MS) {
              logger.dev(`[EnhancedMonitor] Batch: Grace period active (${Math.round(batchOrderAge / 1000)}s < 60s), waiting for webhook: ${order.id}`);

              await measureSupabaseQuery('orders', () =>
                supabase.from('orders').update({
                  updated_at: new Date().toISOString(),
                  metadata: {
                    ...order.metadata,
                    payment_detected_at: new Date().toISOString(),
                    payment_detected_by: 'enhanced_monitor_batch',
                    enhanced_monitor: true
                  }
                }).eq('id', order.id)
              );

              results.details.push({ order_id: order.id, invoice, status: 'paid_waiting_webhook', payment_status: paymentStatus, order_age_seconds: Math.round(batchOrderAge / 1000) });
              continue;
            }

            logger.dev(`[EnhancedMonitor] Batch: Grace period expired (${Math.round(batchOrderAge / 1000)}s >= 60s), delegating to process-completion: ${order.id}`);

            try {
              const completionResult = await callProcessCompletion(invoice, 'enhanced_monitor_batch');

              if (completionResult.success) {
                const completionData = completionResult.data && typeof completionResult.data === 'object'
                  ? (completionResult.data as Record<string, unknown>)
                  : undefined;

                results.processed_successfully++;
                if (completionData?.notification_sent === true) {
                  results.notifications_sent++;
                }
                results.details.push({
                  order_id: order.id,
                  invoice: invoice,
                  status: 'processed_via_completion',
                  payment_status: paymentStatus,
                  completion_result: typeof completionData?.message === 'string' ? completionData.message : 'success'
                });
              } else {
                results.errors++;
                results.details.push({
                  order_id: order.id,
                  invoice: invoice,
                  status: 'processing_failed',
                  payment_status: paymentStatus,
                  error: completionResult.error || 'Unknown error'
                });
              }
            } catch (processError) {
              results.errors++;
              logger.error(` [EnhancedMonitor] Processing error for ${invoice}:`, processError);

              results.details.push({
                order_id: order.id,
                invoice: invoice,
                status: 'processing_error',
                error: processError instanceof Error ? processError.message : 'Unknown error'
              });
            }
          } else {
            results.details.push({
              order_id: order.id,
              invoice: invoice,
              status: 'still_pending',
              payment_status: paymentStatus
            });
          }

          await new Promise(resolve => setTimeout(resolve, 100));
        } catch (orderError) {
          results.errors++;
          logger.error(` [EnhancedMonitor] Error checking order ${order.id}:`, orderError);

          results.details.push({
            order_id: order.id,
            status: 'error',
            error: orderError instanceof Error ? orderError.message : 'Unknown error'
          });
        }
      }

      logger.dev('[EnhancedMonitor] Enhanced payment monitoring completed:', {
        total_checked: results.total_checked,
        completed_found: results.completed_found,
        processed_successfully: results.processed_successfully,
        notifications_sent: results.notifications_sent,
        errors: results.errors
      });

      return NextResponse.json({
        success: true,
        message: 'Enhanced payment monitoring completed',
        results: results,
        checked_at: new Date().toISOString()
      });
    } catch (error) {
      logger.error(' [EnhancedMonitor] Enhanced monitoring error:', error);

      return NextResponse.json(
        {
          error: 'Enhanced monitoring failed',
          message: error instanceof Error ? error.message : 'Unknown error'
        },
        { status: 500 }
      );
    }
  });
}

export async function POST(request: NextRequest) {
  return GET(request);
}
