import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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
    const first = nestedData[0];
    if (first && typeof first === 'object') {
      const firstRecord = first as Record<string, unknown>;
      if (typeof firstRecord.status === 'string') {
        return firstRecord.status;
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
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
      logger.dev('[TopupMonitor] Starting topup payment monitoring');

      const supabase = createServiceRoleSupabase();
      const { searchParams } = new URL(request.url);
      const invoiceParam = (searchParams.get('invoice') || '').trim();

    if (invoiceParam) {
      logger.dev('[TopupMonitor] Checking invoice:', invoiceParam);

      const { data: transaction, error: txError } = await supabase.from('customer_balance_transactions').select('*').eq('reference_type', 'top_up').or(`metadata->>sekalipay_invoice.eq.${invoiceParam},metadata->>sekalipay_ref_id.eq.${invoiceParam},metadata->>sakurupiah_trx_id.eq.${invoiceParam}`).order('created_at', { ascending: false }).limit(1).maybeSingle();

      logger.dev('[TopupMonitor] Transaction query result:', { transaction: !!transaction, error: txError });

      if (!transaction) {
        return NextResponse.json(
          {
            success: false,
            message: 'Topup transaction not found',
            invoice: invoiceParam
          },
          { status: 404 }
        );
      }

      logger.dev('[TopupMonitor] Found transaction:', transaction.id);

      if (transaction.metadata?.payment_status === 'completed') {
        logger.dev('[TopupMonitor] Already processed:', invoiceParam);
        return NextResponse.json({
          success: true,
          message: 'Topup already completed',
          total_checked: 1,
          completed_found: 1,
          processed_successfully: 1,
          notifications_sent: 0,
          errors: 0,
          details: [
            {
              transaction_id: transaction.id,
              invoice: invoiceParam,
              status: 'already_completed',
              already_processed: true
            }
          ]
        });
      }

      const gateway = transaction.metadata?.gateway || 'sekalipay';
      const refId = transaction.metadata?.sekalipay_ref_id || transaction.metadata?.sakurupiah_trx_id || invoiceParam;

      let statusResult;
      if (gateway === 'sekalipay') {
        statusResult = await getSekalipayStatusCached(refId);
        if (!statusResult.status) {
          return NextResponse.json(
            {
              success: false,
              message: 'Payment status check failed',
              error: statusResult.message
            },
            { status: 500 }
          );
        }
      } else {
        statusResult = await getSakurupiahStatusCached(invoiceParam);
        if (!statusResult.success) {
          return NextResponse.json(
            {
              success: false,
              message: 'Payment status check failed',
              error: statusResult.error
            },
            { status: 500 }
          );
        }
      }

      const statusData = statusResult.data;
      const paymentStatus = gateway === 'sekalipay'
        ? extractSekalipayStatus(statusData) || 'unknown'
        : extractSakurupiahStatus(statusData) || 'unknown';
      const isCompleted = isPaymentCompleted(paymentStatus);

      logger.dev('[TopupMonitor] Payment status:', paymentStatus, 'Completed:', isCompleted);

      if (!isCompleted) {
        return NextResponse.json({
          success: true,
          message: 'Payment not yet completed',
          total_checked: 1,
          completed_found: 0,
          processed_successfully: 0,
          notifications_sent: 0,
          errors: 0,
          details: [
            {
              invoice: invoiceParam,
              status: paymentStatus,
              is_completed: false
            }
          ]
        });
      }

      logger.dev('[TopupMonitor] Processing topup payment...');

      const { data: customer, error: customerError } = await supabase.from('customers').select('id, balance, telegram_id, bot_id').eq('id', transaction.customer_id).single();

      if (customerError || !customer) {
        logger.error(' [TopupMonitor] Customer not found:', customerError);
        return NextResponse.json(
          {
            success: false,
            message: 'Customer not found'
          },
          { status: 404 }
        );
      }

      const CLAIM_TIMEOUT_MS = 60000; // 60 seconds
      const existingClaimAt = transaction.metadata?.processing_claimed_at;
      const isClaimExpired = existingClaimAt &&
        (Date.now() - new Date(existingClaimAt).getTime() > CLAIM_TIMEOUT_MS) &&
        transaction.metadata?.payment_status !== 'completed';

      let claimed: { id: string } | null = null;
      let claimError: unknown = null;

      if (isClaimExpired) {
        logger.dev('[TopupMonitor] Expired claim detected, forcing re-claim:', transaction.id);
        const result = await supabase
          .from('customer_balance_transactions')
          .update({
            metadata: {
              ...transaction.metadata,
              processing_claimed_by: 'topup_monitor',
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
              processing_claimed_by: 'topup_monitor',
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
        logger.warn('[TopupMonitor] Claim error (non-fatal):', claimError);
      }

      if (!claimed && !isClaimExpired) {
        logger.dev(' [TopupMonitor] Topup already claimed by another process, skipping:', transaction.id);
        return NextResponse.json({
          success: true,
          message: 'Topup already completed',
          total_checked: 1,
          completed_found: 1,
          processed_successfully: 1,
          notifications_sent: 0,
          errors: 0,
          details: [
            {
              transaction_id: transaction.id,
              invoice: invoiceParam,
              status: 'already_claimed',
              already_processed: true
            }
          ]
        });
      }

      logger.dev(' [TopupMonitor] Topup claim acquired:', transaction.id);

      const { data: result, error: rpcError } = await supabase
        .rpc('process_topup_payment', {
          p_transaction_id: transaction.id,
          p_customer_id: customer.id,
          p_amount: transaction.amount
        })
        .single();

      if (rpcError || !result) {
        logger.error(' [TopupMonitor] RPC error:', rpcError);
        return NextResponse.json(
          {
            success: false,
            message: 'Failed to process topup payment',
            error: rpcError?.message
          },
          { status: 500 }
        );
      }

      const rpcResult = result as { success: boolean; already_processed: boolean; new_balance: number; balance_before: number };

      if (rpcResult.already_processed) {
        logger.dev('[TopupMonitor] Already processed:', invoiceParam);
        return NextResponse.json({
          success: true,
          message: 'Topup already completed',
          total_checked: 1,
          completed_found: 1,
          processed_successfully: 1,
          notifications_sent: 0,
          errors: 0,
          details: [
            {
              transaction_id: transaction.id,
              invoice: invoiceParam,
              status: 'already_completed',
              already_processed: true
            }
          ]
        });
      }

      if (!rpcResult.success) {
        logger.error(' [TopupMonitor] Payment processing failed');
        return NextResponse.json(
          {
            success: false,
            message: 'Payment processing failed'
          },
          { status: 500 }
        );
      }

      const currentBalance = rpcResult.balance_before;
      const newBalance = rpcResult.new_balance;
      const topupAmount = transaction.amount;

      logger.dev('[TopupMonitor] Balance update:', {
        current: currentBalance,
        topup: topupAmount,
        new: newBalance
      });

      logger.dev('[TopupMonitor] Topup completed successfully!');

      const { data: freshTxn } = await supabase
        .from('customer_balance_transactions')
        .select('metadata')
        .eq('id', transaction.id)
        .single();

      await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...(freshTxn?.metadata || {}),
            topup_monitor: true,
            old_balance: currentBalance,
            new_balance: newBalance
          }
        })
        .eq('id', transaction.id);

      const alreadyNotified = freshTxn?.metadata?.notification_sent === true;

      let notificationSent = false;

      if (alreadyNotified) {
        logger.dev('[TopupMonitor] Notification already sent by webhook, skipping');
        notificationSent = true;
      } else {
        try {
          const notifyUrl = getInternalApiUrl('/api/telegram/notify-topup-success');
          logger.dev('[TopupMonitor] Calling notify-topup-success endpoint...');

          const notifyRes = await fetch(notifyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              telegram_user_id: customer.telegram_id,
              customer_id: customer.id,
              amount: topupAmount,
              new_balance: newBalance,
              transaction_id: transaction.id
            })
          });

          if (notifyRes.ok) {
            const notifyData = await notifyRes.json();
            logger.dev('[TopupMonitor] Notification sent via notify endpoint:', notifyData.bot_source);
            notificationSent = true;

            await supabase
              .from('customer_balance_transactions')
              .update({
                metadata: {
                  ...transaction.metadata,
                  notification_sent: true
                }
              })
              .eq('id', transaction.id);
          } else {
            const errorText = await notifyRes.text();
            logger.warn('[TopupMonitor] Notify endpoint failed:', errorText);
          }
        } catch (notifyErr) {
          logger.error(' [TopupMonitor] Failed to call notify-topup-success:', notifyErr);
        }
      }

      return NextResponse.json({
        success: true,
        message: 'Topup completed successfully',
        total_checked: 1,
        completed_found: 1,
        processed_successfully: 1,
        notifications_sent: notificationSent ? 1 : 0,
        errors: 0,
        details: [
          {
            transaction_id: transaction.id,
            invoice: invoiceParam,
            status: 'processed_and_completed',
            payment_status: paymentStatus,
            amount: topupAmount,
            balance_before: currentBalance,
            balance_after: newBalance,
            notification_sent: notificationSent,
            telegram_user_id: customer.telegram_id
          }
        ],
        results: {
          total_checked: 1,
          completed_found: 1,
          processed_successfully: 1,
          notifications_sent: notificationSent ? 1 : 0,
          errors: 0,
          details: [
            {
              transaction_id: transaction.id,
              invoice: invoiceParam,
              status: 'processed_and_completed',
              payment_status: paymentStatus,
              amount: topupAmount,
              balance_before: currentBalance,
              balance_after: newBalance,
              notification_sent: notificationSent,
              telegram_user_id: customer.telegram_id
            }
          ]
        }
      });
    }

    logger.dev('[TopupMonitor] Checking all pending topups...');

    const { data: pendingTopups } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('reference_type', 'top_up')
      .is('metadata->>payment_status', null)
      .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .order('created_at', { ascending: false })
      .limit(50);

    if (!pendingTopups || pendingTopups.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No pending topups found',
        checked: 0
      });
    }

    logger.dev(`[TopupMonitor] Found ${pendingTopups.length} pending topups`);

    let completed = 0;
    const results: Array<Record<string, unknown>> = [];

    for (const txn of pendingTopups) {
      const invoice = txn.metadata?.sekalipay_invoice || txn.metadata?.sakurupiah_trx_id || txn.reference_id;
      if (!invoice) continue;

      try {
        const checkUrl = new URL(request.url);
        checkUrl.searchParams.set('invoice', invoice);

        const response = await fetch(checkUrl.toString());
        const data = await response.json();

        if (data.success && data.new_balance) {
          completed++;
          results.push({
            invoice,
            transaction_id: data.transaction_id,
            amount: data.amount
          });
        }
      } catch (error) {
        logger.error(` [TopupMonitor] Error checking ${invoice}:`, error);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Topup monitor completed`,
      total_pending: pendingTopups.length,
      completed,
      results
    });
  } catch (error) {
    logger.error(' [TopupMonitor] Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Topup monitor error',
        error: (error as Error).message
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
