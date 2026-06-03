import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServerSupabase } from '@/lib/supabase';
import { getUserPlanSummary } from '@/lib/subscription-middleware';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type ProfileStats = {
  activeBots: number;
  totalStores: number;
  totalProducts: number;
  ordersThisMonth: number;
};

type PlanSummaryResponse = {
  plan: unknown;
  usage: unknown;
  limits: unknown;
  subscription: unknown;
} | null;

type StatsResponse = {
  stats: ProfileStats;
  planSummary: PlanSummaryResponse;
};

const CACHE_TTL_MS = 30_000;
const statsCache = new Map<string, CacheEntry<StatsResponse>>();
const inFlight = new Map<string, Promise<unknown>>();

const getCached = (key: string): StatsResponse | null => {
  const entry = statsCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      statsCache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = (key: string, data: StatsResponse): void => {
  statsCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
};

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlight.get(key);
  if (current) {
    return current as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending as Promise<unknown>);
  return pending;
};

const getStartOfMonthIso = (): string => {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  return startOfMonth.toISOString();
};

const countRows = async (
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  table: 'bots' | 'products' | 'orders',
  options: {
    userId?: string;
    storeIds?: string[];
    status?: string;
    gteCreatedAt?: string;
  } = {},
): Promise<number> => {
  let query = supabase.from(table).select('id', { count: 'exact', head: true });

  if (options.userId) {
    query = query.eq('user_id', options.userId);
  }

  if (options.status) {
    query = query.eq('status', options.status);
  }

  if (options.storeIds && options.storeIds.length > 0) {
    query = query.in('store_id', options.storeIds);
  }

  if (options.gteCreatedAt) {
    query = query.gte('created_at', options.gteCreatedAt);
  }

  const { count, error } = await query;
  if (error) {
    logger.error(`[Profile Stats] Error counting ${table}:`, error);
    return 0;
  }

  return count || 0;
};

const getStoreIds = async (
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  userId: string,
): Promise<string[]> => {
  const { data, error } = await supabase
    .from('stores')
    .select('id')
    .eq('user_id', userId);

  if (error || !data) {
    if (error) {
      logger.error('[Profile Stats] Error fetching stores:', error);
    }
    return [];
  }

  return data.map(row => row.id);
};

const loadStats = async (
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  userId: string,
  forceRefresh = false,
): Promise<StatsResponse> => {
  const key = `profile-stats:${userId}`;

  if (!forceRefresh) {
    const cached = getCached(key);
    if (cached) {
      return cached;
    }
  }

  return withInFlight(key, async () => {
    if (!forceRefresh) {
      const cached = getCached(key);
      if (cached) {
        return cached;
      }
    }

    const storeIds = await getStoreIds(supabase, userId);

    const activeBotsPromise = countRows(supabase, 'bots', { userId, status: 'active' });
    const totalStoresPromise = Promise.resolve(storeIds.length);
    const totalProductsPromise =
      storeIds.length > 0 ? countRows(supabase, 'products', { storeIds }) : Promise.resolve(0);
    const ordersThisMonthPromise =
      storeIds.length > 0
        ? countRows(supabase, 'orders', { storeIds, gteCreatedAt: getStartOfMonthIso() })
        : Promise.resolve(0);
    const planSummaryPromise = getUserPlanSummary(userId);

    const [activeBots, totalStores, totalProducts, ordersThisMonth, planSummaryRaw] = await Promise.all([
      activeBotsPromise,
      totalStoresPromise,
      totalProductsPromise,
      ordersThisMonthPromise,
      planSummaryPromise,
    ]);

    const stats: ProfileStats = {
      activeBots,
      totalStores,
      totalProducts,
      ordersThisMonth,
    };

    const planSummary: PlanSummaryResponse = planSummaryRaw.hasSubscription
      ? {
          plan: planSummaryRaw.plan,
          usage: planSummaryRaw.usage,
          limits: planSummaryRaw.limits,
          subscription: planSummaryRaw.subscription,
        }
      : null;

    const payload: StatsResponse = {
      stats,
      planSummary,
    };

    setCached(key, payload);
    return payload;
  });
};

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ success: false, error: 'Profile not found' }, { status: 404 });
    }

    const forceRefresh = new URL(request.url).searchParams.get('refresh') === 'true';
    const payload = await loadStats(supabase, user.id, forceRefresh);

    return NextResponse.json({
      success: true,
      stats: payload.stats,
      planSummary: payload.planSummary,
    });
  } catch (error) {
    logger.error('Error in profile stats API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
