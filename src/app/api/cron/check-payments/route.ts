import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonResult = { body: unknown; status: number };

const CACHE_TTL_MS = 10_000;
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

async function runProxyCheck(): Promise<JsonResult> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return json({ success: false, error: 'Unauthorized' }, 401);
  }

  const checkResponse = await fetch(getInternalApiUrl('/api/cron/check-pending-payments'), {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cronSecret}`
    }
  });

  const checkData = await checkResponse.json();

  if (checkResponse.ok) {
    return json({
      success: true,
      message: 'Proxied to check-pending-payments (this endpoint is deprecated)',
      result: checkData
    });
  }

  return json({ success: false, error: 'Payment check failed', details: checkData }, 500);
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

  inFlightExecution = runProxyCheck()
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
    logger.dev('[Cron] check-payments (deprecated) -> redirecting to check-pending-payments');

    if (!isAuthorized(request)) {
      logger.dev('[Cron] Unauthorized cron request');
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const result = await executeWithCache();
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    logger.error('[Cron] Cron job error:', error);
    return NextResponse.json({ success: false, error: 'Cron job failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
