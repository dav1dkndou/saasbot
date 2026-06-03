import { NextRequest } from 'next/server';
import { logger } from '@/lib/logger';
import { getTransactionLimitsOverview, checkTransactionLimitAction } from '@/lib/transaction-limits-service';
import { successResponse, errorResponse } from '@/features/common';
import { withEndpointMetrics } from '@/lib/observability/endpoint-metrics';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const OVERVIEW_TTL_MS = 15_000;
const ACTION_TTL_MS = 5_000;

function getCached<T>(key: string): T | null {
  const entry = cacheStore.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    cacheStore.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  cacheStore.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

async function fromCache<T>(key: string, ttlMs: number, resolver: () => Promise<T>): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== null) {
    return cached;
  }
  const value = await resolver();
  setCached(key, value, ttlMs);
  return value;
}

export async function GET(request: NextRequest) {
  return withEndpointMetrics('api.subscription.transaction-limits.GET', async () => {
    try {
      const { searchParams } = new URL(request.url);
      const authUserId = searchParams.get('user_id');

      if (!authUserId) {
        return errorResponse('user_id is required', 400);
      }

      const cacheKey = `subscription:transaction-limits:overview:${authUserId}`;
      const responseData = await fromCache(cacheKey, OVERVIEW_TTL_MS, async () => getTransactionLimitsOverview(authUserId));

      return successResponse(responseData);
    } catch (_error) {
      return errorResponse('Internal server error', 500);
    }
  });
}

export async function POST(request: NextRequest) {
  return withEndpointMetrics('api.subscription.transaction-limits.POST', async () => {
    try {
      const body = await request.json();
      const authUserId = typeof body.user_id === 'string' ? body.user_id : '';
      const action = typeof body.action === 'string' && body.action ? body.action : 'process_transaction';

      if (!authUserId) {
        return errorResponse('user_id is required', 400);
      }

      const cacheKey = `subscription:transaction-limits:action:${authUserId}:${action}`;
      const result = await fromCache(cacheKey, ACTION_TTL_MS, async () => checkTransactionLimitAction(authUserId, action));
      return successResponse(result);
    } catch (error) {
      logger.error('[TransactionLimits] POST error:', error);
      return successResponse({
        allowed: true,
        action: 'process_transaction',
        current_usage: 0,
        limit: 10000,
        remaining: 10000,
        message: 'Error checking limits, allowing transaction',
        upgrade_required: false
      });
    }
  });
}
