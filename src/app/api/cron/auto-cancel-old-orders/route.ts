import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { stockReservationService } from '@/services/stock';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type AutoCancelOrder = {
  id: string;
  created_at: string;
  metadata: Record<string, unknown> | null;
};

type JsonResult = { body: unknown; status: number };

const CACHE_TTL_MS = 20_000;
let lastExecution: { result: JsonResult; expiresAt: number } | null = null;
let inFlightExecution: Promise<JsonResult> | null = null;

function nowMs(): number {
  return Date.now();
}

function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  return !!cronSecret && authHeader === `Bearer ${cronSecret}`;
}

function json(body: unknown, status = 200): JsonResult {
  return { body, status };
}

async function runAutoCancel(): Promise<JsonResult> {
  logger.dev('[AutoCancel] Starting auto-cancel check for old pending orders');

  const supabase = createServiceRoleSupabase();
  const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const { data: oldOrdersRaw, error: ordersError } = await supabase
    .from('orders')
    .select('id, created_at, metadata, telegram_user_id')
    .eq('payment_status', 'pending')
    .lt('created_at', fifteenMinutesAgo)
    .order('created_at', { ascending: true })
    .limit(100);

  if (ordersError) {
    logger.error('[AutoCancel] Database error:', ordersError);
    return json({ success: false, error: 'Database error' }, 500);
  }

  const oldOrders = (oldOrdersRaw || []) as AutoCancelOrder[];

  const results: {
    total_checked: number;
    cancelled: number;
    errors: number;
    details: Array<Record<string, unknown>>;
  } = {
    total_checked: oldOrders.length,
    cancelled: 0,
    errors: 0,
    details: []
  };

  if (oldOrders.length === 0) {
    return json({
      success: true,
      message: 'No old pending orders to cancel',
      results,
      checked_at: new Date().toISOString()
    });
  }

  for (const order of oldOrders) {
    try {
      const orderAge = Math.floor((Date.now() - new Date(order.created_at).getTime()) / 1000 / 60);

      const metadata = (order.metadata || {}) as Record<string, unknown>;
      const { error: updateError } = await supabase
        .from('orders')
        .update({
          status: 'cancelled',
          payment_status: 'failed',
          updated_at: new Date().toISOString(),
          metadata: {
            ...metadata,
            cancelled_reason: 'auto_cancelled_after_15_minutes',
            cancelled_at: new Date().toISOString(),
            auto_cancelled: true
          }
        })
        .eq('id', order.id);

      if (updateError) {
        logger.error(`[AutoCancel] Failed to cancel order ${order.id}:`, updateError);
        results.errors++;
        results.details.push({ order_id: order.id, status: 'error', error: updateError.message });
        continue;
      }

      const reservedAccountIds = metadata.reserved_account_ids;
      if (Array.isArray(reservedAccountIds) && reservedAccountIds.length > 0) {
        try {
          const accountIds = reservedAccountIds.filter((item): item is string => typeof item === 'string');
          const releaseResult = await stockReservationService.releaseStock({ accountIds });
          if (!releaseResult.success) {
            logger.warn(`[AutoCancel] Failed to release reservations for order ${order.id}:`, releaseResult.error);
          }
        } catch (releaseError) {
          logger.warn(`[AutoCancel] Error releasing reservations for order ${order.id}:`, releaseError);
        }
      } else {
        try {
          const { error: releaseErr } = await supabase
            .from('product_accounts')
            .update({ status: 'available', order_id: null, notes: null })
            .eq('order_id', order.id)
            .eq('status', 'reserved');

          if (releaseErr) {
            logger.warn(`[AutoCancel] Fallback release error for order ${order.id}:`, releaseErr);
          }
        } catch (fallbackErr) {
          logger.warn(`[AutoCancel] Fallback release exception for order ${order.id}:`, fallbackErr);
        }
      }

      results.cancelled++;
      results.details.push({ order_id: order.id, status: 'cancelled', age_minutes: orderAge });
    } catch (orderError) {
      results.errors++;
      logger.error(`[AutoCancel] Error processing order ${order.id}:`, orderError);
      results.details.push({
        order_id: order.id,
        status: 'error',
        error: orderError instanceof Error ? orderError.message : 'Unknown error'
      });
    }
  }

  logger.dev(`[AutoCancel] Completed: ${results.cancelled} cancelled, ${results.errors} errors`);

  return json({
    success: true,
    message: 'Auto-cancel completed',
    results,
    checked_at: new Date().toISOString()
  });
}

async function executeWithCache(): Promise<JsonResult> {
  const cached = lastExecution;
  const ts = nowMs();
  if (cached && cached.expiresAt > ts) {
    return cached.result;
  }

  if (inFlightExecution) {
    return inFlightExecution;
  }

  inFlightExecution = runAutoCancel()
    .then((result) => {
      lastExecution = { result, expiresAt: nowMs() + CACHE_TTL_MS };
      return result;
    })
    .finally(() => {
      inFlightExecution = null;
    });

  return inFlightExecution;
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const result = await executeWithCache();
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    logger.error('[AutoCancel] Error:', error);
    return NextResponse.json(
      {
        error: 'Auto-cancel failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
