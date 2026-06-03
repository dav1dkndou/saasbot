import { NextRequest, NextResponse } from 'next/server';
import { botUsageService } from '@/services/bot-usage';
import { withErrorHandler, errorResponse, parseBody, validateRequired } from '@/features/common';
import type { TrackUsageParams } from '@/services/bot-usage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type UsageStatsResult = Awaited<ReturnType<typeof botUsageService.getUsageStats>>;

const USAGE_STATS_TTL_MS = 15_000;

const usageStatsCache = new Map<string, { value: UsageStatsResult; expiresAt: number }>();
const usageStatsInFlight = new Map<string, Promise<UsageStatsResult>>();

function nowMs(): number {
  return Date.now();
}

function toPositiveInt(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < 1) return fallback;
  return parsed;
}

function buildUsageStatsKey(botId: string, userId: string, days: number): string {
  return `${botId}:${userId}:${days}`;
}

function invalidateUsageStatsCache(botId: string, userId: string): void {
  const prefix = `${botId}:${userId}:`;
  for (const key of usageStatsCache.keys()) {
    if (key.startsWith(prefix)) {
      usageStatsCache.delete(key);
    }
  }
  for (const key of usageStatsInFlight.keys()) {
    if (key.startsWith(prefix)) {
      usageStatsInFlight.delete(key);
    }
  }
}

async function getUsageStatsCached(botId: string, userId: string, days: number): Promise<UsageStatsResult> {
  const key = buildUsageStatsKey(botId, userId, days);
  const ts = nowMs();
  const cached = usageStatsCache.get(key);
  if (cached && cached.expiresAt > ts) {
    return cached.value;
  }

  const inFlight = usageStatsInFlight.get(key);
  if (inFlight) {
    return inFlight;
  }

  const request = botUsageService
    .getUsageStats({
      bot_id: botId,
      user_id: userId,
      days
    })
    .then((value) => {
      usageStatsCache.set(key, { value, expiresAt: nowMs() + USAGE_STATS_TTL_MS });
      return value;
    })
    .finally(() => {
      usageStatsInFlight.delete(key);
    });

  usageStatsInFlight.set(key, request);
  return request;
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<TrackUsageParams>(request);
  validateRequired(body, ['bot_id', 'user_id', 'usage_type']);

  const result = await botUsageService.trackUsage({
    bot_id: body.bot_id,
    user_id: body.user_id,
    usage_type: body.usage_type,
    quantity: body.quantity,
    metadata: body.metadata,
    order_id: body.order_id
  });

  if (!result.success) {
    return errorResponse(result.error || 'Failed to track usage', 400);
  }

  invalidateUsageStatsCache(body.bot_id, body.user_id);

  return NextResponse.json(result);
});

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const bot_id = searchParams.get('bot_id');
  const user_id = searchParams.get('user_id');
  const days = toPositiveInt(searchParams.get('days'), 30);

  if (!bot_id || !user_id) {
    return errorResponse('bot_id and user_id are required', 400);
  }

  const result = await getUsageStatsCached(bot_id, user_id, days);

  if (!result.success) {
    return errorResponse(result.error || 'Failed to get usage stats', 404);
  }

  return NextResponse.json(result);
});
