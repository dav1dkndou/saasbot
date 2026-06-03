import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { stockReservationService } from '@/services/stock';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonResult = { body: unknown; status: number };

const CACHE_TTL_MS = 15_000;
let lastExecution: { result: JsonResult; expiresAt: number } | null = null;
let inFlightExecution: Promise<JsonResult> | null = null;

function nowMs(): number {
  return Date.now();
}

function json(body: unknown, status = 200): JsonResult {
  return { body, status };
}

function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return false;
  }

  const vercelCronHeader = request.headers.get('x-vercel-cron-secret');
  const internalCronHeader = request.headers.get('x-internal-cron');

  return authHeader === `Bearer ${cronSecret}` || vercelCronHeader === cronSecret || internalCronHeader === cronSecret;
}

async function runReleaseReservations(): Promise<JsonResult> {
  logger.dev('[Cron] Starting release expired reservations job');
  const result = await stockReservationService.releaseExpiredReservations();

  if (!result.success) {
    logger.error('[Cron] Failed to release expired reservations:', result.error);
    return json({ success: false, error: result.error }, 500);
  }

  return json({
    success: true,
    released: result.releasedCount,
    timestamp: new Date().toISOString()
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

  inFlightExecution = runReleaseReservations()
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
    logger.error('[Cron] Exception in release expired reservations:', error);
    return NextResponse.json({
      success: false,
      error: 'Internal server error'
    }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
