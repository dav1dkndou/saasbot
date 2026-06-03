import { NextRequest, NextResponse } from 'next/server';
import { getEndpointMetricsSummary } from '@/lib/observability/endpoint-metrics';
import { getPollingStatsSummary } from '@/lib/observability/polling-stats';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ObservabilityHealthPayload = {
  success: true;
  health: {
    generatedAt: string;
    process: {
      uptimeSec: number;
      memoryRssMb: number;
      memoryHeapUsedMb: number;
    };
    endpointMetrics: ReturnType<typeof getEndpointMetricsSummary>;
    pollingMetrics: ReturnType<typeof getPollingStatsSummary>;
  };
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const HEALTH_CACHE_TTL_MS = 5_000;
const healthCache = new Map<string, CacheEntry<ObservabilityHealthPayload>>();
const inFlightRequests = new Map<string, Promise<ObservabilityHealthPayload>>();

const getCachedHealth = (): ObservabilityHealthPayload | null => {
  const entry = healthCache.get('observability-health');
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      healthCache.delete('observability-health');
    }
    return null;
  }
  return entry.data;
};

const setCachedHealth = (payload: ObservabilityHealthPayload) => {
  healthCache.set('observability-health', {
    data: payload,
    expiresAt: Date.now() + HEALTH_CACHE_TTL_MS
  });
};

const buildHealthPayload = (): ObservabilityHealthPayload => ({
  success: true,
  health: {
    generatedAt: new Date().toISOString(),
    process: {
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      memoryHeapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
    },
    endpointMetrics: getEndpointMetricsSummary(),
    pollingMetrics: getPollingStatsSummary()
  }
});

const withInFlight = async (loader: () => Promise<ObservabilityHealthPayload>): Promise<ObservabilityHealthPayload> => {
  const existing = inFlightRequests.get('observability-health');
  if (existing) {
    return existing;
  }

  const pending = loader().finally(() => {
    inFlightRequests.delete('observability-health');
  });
  inFlightRequests.set('observability-health', pending);
  return pending;
};

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const authHeader = request.headers.get('authorization') || '';
  return authHeader === `Bearer ${secret}`;
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const cached = getCachedHealth();
  if (cached) {
    return NextResponse.json(cached);
  }

  const payload = await withInFlight(async () => {
    const fromCache = getCachedHealth();
    if (fromCache) {
      return fromCache;
    }

    const freshPayload = buildHealthPayload();
    setCachedHealth(freshPayload);
    return freshPayload;
  });

  return NextResponse.json(payload);
}
