import { NextRequest } from 'next/server';
import { plansService } from '@/services/plans';
import { withErrorHandler, successResponse, parseQueryParams } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type PlansPayload = {
  plans: unknown;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const ROUTE_CACHE_TTL_MS = 30_000;
const plansCache = new Map<string, CacheEntry<PlansPayload>>();
const inFlight = new Map<string, Promise<PlansPayload>>();

const getCached = (key: string): PlansPayload | null => {
  const entry = plansCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      plansCache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = (key: string, data: PlansPayload): void => {
  plansCache.set(key, {
    data,
    expiresAt: Date.now() + ROUTE_CACHE_TTL_MS
  });
};

const loadPlans = async (key: string): Promise<PlansPayload> => {
  const existing = inFlight.get(key);
  if (existing) {
    return existing;
  }

  const pending = plansService
    .getPlans({ forceRefresh: false })
    .then(plans => {
      const payload = { plans };
      setCached(key, payload);
      return payload;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, pending);
  return pending;
};

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url);
  const forceRefresh = params.refresh === 'true';

  if (forceRefresh) {
    const plans = await plansService.getPlans({ forceRefresh: true });
    const payload = { plans };
    setCached('all', payload);
    return successResponse(payload);
  }

  const cached = getCached('all');
  if (cached) {
    return successResponse(cached);
  }

  const payload = await loadPlans('all');
  return successResponse(payload);
});
