import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { withErrorHandler } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface HealthCheck {
  database: string;
  api: string;
  response_time_ms?: number;
}

interface HealthResponse {
  status: 'healthy' | 'unhealthy' | 'degraded';
  checks: HealthCheck;
  timestamp: string;
  uptime: number;
}

type HealthResult = {
  health: HealthResponse;
  statusCode: number;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const HEALTH_CACHE_TTL_MS = 5_000;
const healthCache = new Map<string, CacheEntry<HealthResult>>();
const inFlightRequests = new Map<string, Promise<HealthResult>>();

const getCachedHealth = (): HealthResult | null => {
  const entry = healthCache.get('health');
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      healthCache.delete('health');
    }
    return null;
  }
  return entry.data;
};

const setCachedHealth = (data: HealthResult) => {
  healthCache.set('health', {
    data,
    expiresAt: Date.now() + HEALTH_CACHE_TTL_MS
  });
};

const withInFlight = async (loader: () => Promise<HealthResult>): Promise<HealthResult> => {
  const existing = inFlightRequests.get('health');
  if (existing) {
    return existing;
  }

  const pending = loader().finally(() => {
    inFlightRequests.delete('health');
  });
  inFlightRequests.set('health', pending);
  return pending;
};

async function checkHealth(): Promise<{ health: HealthResponse; statusCode: number }> {
  const startTime = Date.now();

  const health: HealthResponse = {
    status: 'healthy',
    checks: { database: 'unknown', api: 'healthy' },
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  };

  const supabase = createServiceRoleSupabase();
  const { error } = await supabase.from('profiles').select('id').limit(1);

  if (error) {
    logger.error('[Health] Database check failed:', error);
    health.checks.database = 'unhealthy';
    health.status = 'degraded';
  } else {
    health.checks.database = 'healthy';
  }

  health.checks.response_time_ms = Date.now() - startTime;
  const statusCode = health.status === 'healthy' ? 200 : 503;

  return { health, statusCode };
}

export const GET = withErrorHandler(async (_request: NextRequest) => {
  const cached = getCachedHealth();
  if (cached) {
    return NextResponse.json(cached.health, { status: cached.statusCode });
  }

  const result = await withInFlight(async () => {
    const fromCache = getCachedHealth();
    if (fromCache) {
      return fromCache;
    }

    const freshResult = await checkHealth();
    setCachedHealth(freshResult);
    return freshResult;
  });

  return NextResponse.json(result.health, { status: result.statusCode });
});

export const POST = GET;
