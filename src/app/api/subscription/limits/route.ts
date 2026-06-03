import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { createRouteHandlerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { successResponse, errorResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type PlanLimits = {
  bots?: number;
  stores?: number;
  products?: number;
  transactions?: number;
  transactions_per_month?: number;
};

type SubscriptionPlan = {
  slug?: string;
  name?: string;
  limits?: unknown;
};

type ActiveSubscription = {
  status?: string;
  is_trial?: boolean;
  subscription_plans?: SubscriptionPlan | null;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const PROFILE_ID_TTL_MS = 60_000;
const SUBSCRIPTION_TTL_MS = 20_000;
const COUNT_TTL_MS = 15_000;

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

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return value as Record<string, unknown>;
}

function toInt(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function parsePlanLimits(raw: unknown): PlanLimits {
  if (!raw) {
    return {};
  }
  if (typeof raw === 'string') {
    try {
      return toRecord(JSON.parse(raw)) as PlanLimits;
    } catch (error) {
      logger.error('[Limits] Failed to parse limits string:', raw, error);
      return {};
    }
  }
  return toRecord(raw) as PlanLimits;
}

function getDefaultLimitsForPlan(basePlanSlug: string) {
  return {
    max_bots: basePlanSlug === 'basic' ? 1 : basePlanSlug === 'pro' ? 3 : 1,
    max_stores: basePlanSlug === 'basic' ? 1 : basePlanSlug === 'pro' ? 3 : 1,
    max_products_per_store: basePlanSlug === 'basic' ? 50 : basePlanSlug === 'pro' ? -1 : 50,
    max_orders_per_month: basePlanSlug === 'basic' ? 10000 : basePlanSlug === 'pro' ? -1 : 10000
  };
}

function getResolvedLimits(plan: SubscriptionPlan | null | undefined) {
  const planSlug = plan?.slug || 'basic';
  const basePlanSlug = planSlug.replace('_monthly', '').replace('_yearly', '');
  const planLimits = parsePlanLimits(plan?.limits);
  const defaults = getDefaultLimitsForPlan(basePlanSlug);
  const transactionLimitFromDB = planLimits.transactions ?? planLimits.transactions_per_month;

  return {
    max_bots: planLimits.bots !== undefined ? toInt(planLimits.bots, defaults.max_bots) : defaults.max_bots,
    max_stores: planLimits.stores !== undefined ? toInt(planLimits.stores, defaults.max_stores) : defaults.max_stores,
    max_products_per_store:
      planLimits.products !== undefined ? toInt(planLimits.products, defaults.max_products_per_store) : defaults.max_products_per_store,
    max_orders_per_month:
      transactionLimitFromDB !== undefined ? toInt(transactionLimitFromDB, defaults.max_orders_per_month) : defaults.max_orders_per_month
  };
}

function getDefaultFreePayload() {
  return {
    limits: {
      max_bots: 0,
      max_stores: 0,
      max_products_per_store: 0,
      max_orders_per_month: 0
    },
    usage: {
      bots: 0,
      stores: 0,
      products: 0,
      transactions_this_month: 0
    },
    usage_percentages: {
      bots: 0,
      stores: 0,
      products: 0,
      orders: 0
    },
    can_create_bot: false,
    can_create_store: false,
    can_process_orders: false,
    warnings: {
      bots_near_limit: false,
      stores_near_limit: false,
      products_near_limit: false,
      orders_near_limit: false
    },
    subscription: {
      plan_name: 'Free',
      plan_slug: 'free',
      is_trial: false,
      status: 'inactive'
    }
  };
}

async function getProfileId(authUserId: string): Promise<string> {
  return fromCache<string>(`subscription:limits:profile:${authUserId}`, PROFILE_ID_TTL_MS, async () => {
    const supabase = createServiceRoleSupabase();
    const { data: profile, error } = await supabase.from('profiles').select('id').eq('user_id', authUserId).single();

    if (error || !profile) {
      throw new Error(`Failed to get user profile: ${error?.message || 'Profile not found'}`);
    }

    return profile.id;
  });
}

async function getActiveSubscription(profileId: string): Promise<{ data: ActiveSubscription | null; error: unknown }> {
  return fromCache(`subscription:limits:sub:${profileId}`, SUBSCRIPTION_TTL_MS, async () => {
    const serviceSupabase = createServiceRoleSupabase();
    const result = await serviceSupabase
      .from('user_subscriptions')
      .select(
        `
        *,
        subscription_plans!inner(*)
      `
      )
      .eq('user_id', profileId)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return {
      data: (result.data as ActiveSubscription | null) || null,
      error: result.error
    };
  });
}

async function getBotsCount(userId: string): Promise<number> {
  return fromCache<number>(`subscription:limits:bots:${userId}`, COUNT_TTL_MS, async () => {
    const serviceSupabase = createServiceRoleSupabase();
    const { count } = await serviceSupabase.from('bots').select('*', { count: 'exact', head: true }).eq('user_id', userId);
    return count || 0;
  });
}

async function getStoresCount(userId: string): Promise<number> {
  return fromCache<number>(`subscription:limits:stores:${userId}`, COUNT_TTL_MS, async () => {
    const serviceSupabase = createServiceRoleSupabase();
    const { count } = await serviceSupabase.from('stores').select('*', { count: 'exact', head: true }).eq('user_id', userId);
    return count || 0;
  });
}

async function getProductsCount(userId: string): Promise<number> {
  return fromCache<number>(`subscription:limits:products:${userId}`, COUNT_TTL_MS, async () => {
    const serviceSupabase = createServiceRoleSupabase();
    const { count } = await serviceSupabase
      .from('products')
      .select('*, stores!inner(*)', { count: 'exact', head: true })
      .eq('stores.user_id', userId);
    return count || 0;
  });
}

async function getMonthlyOrdersCount(userId: string): Promise<number> {
  const now = new Date();
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  return fromCache<number>(`subscription:limits:orders:${userId}:${monthKey}`, COUNT_TTL_MS, async () => {
    const serviceSupabase = createServiceRoleSupabase();
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const startOfMonthStr = startOfMonth.toISOString().slice(0, 10);
    const endOfMonthStr = new Date().toISOString().slice(0, 10);

    const { data: userBots } = await serviceSupabase.from('bots').select('id').eq('user_id', userId);

    if (!userBots || userBots.length === 0) {
      return 0;
    }

    const botIds = userBots.map(bot => bot.id);
    const { data: botUsageData, error } = await serviceSupabase
      .from('bot_usage')
      .select('count')
      .in('bot_id', botIds)
      .eq('usage_type', 'order_processed')
      .gte('date', startOfMonthStr)
      .lte('date', endOfMonthStr);

    if (error || !botUsageData) {
      return 0;
    }

    return botUsageData.reduce((total, record) => total + (record.count || 0), 0);
  });
}

function buildUsagePercentages(
  usage: { bots: number; stores: number; products: number; orders_this_month: number },
  limits: { max_bots: number; max_stores: number; max_products_per_store: number; max_orders_per_month: number }
) {
  return {
    bots: limits.max_bots === -1 ? 0 : limits.max_bots > 0 ? (usage.bots / limits.max_bots) * 100 : 0,
    stores: limits.max_stores === -1 ? 0 : limits.max_stores > 0 ? (usage.stores / limits.max_stores) * 100 : 0,
    products:
      limits.max_products_per_store === -1
        ? 0
        : limits.max_products_per_store > 0
          ? (usage.products / limits.max_products_per_store) * 100
          : 0,
    orders:
      limits.max_orders_per_month === -1
        ? 0
        : limits.max_orders_per_month > 0
          ? (usage.orders_this_month / limits.max_orders_per_month) * 100
          : 0
  };
}

export async function GET(_request: NextRequest) {
  try {
    const supabase = await createRouteHandlerSupabase();
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return errorResponse('Unauthorized', 401);
    }

    const profileId = await getProfileId(user.id);
    const subscriptionResult = await getActiveSubscription(profileId);

    if (subscriptionResult.error) {
      return successResponse(getDefaultFreePayload());
    }

    const subscription = subscriptionResult.data;
    const plan = subscription?.subscription_plans;
    const limits = getResolvedLimits(plan);

    const [bots, stores, products, ordersThisMonth] = await Promise.all([
      getBotsCount(user.id),
      getStoresCount(user.id),
      getProductsCount(user.id),
      getMonthlyOrdersCount(user.id)
    ]);

    const usage = {
      bots,
      stores,
      products,
      orders_this_month: ordersThisMonth,
      transactions_this_month: ordersThisMonth
    };

    const usage_percentages = buildUsagePercentages(usage, limits);

    const can_create_bot = limits.max_bots === -1 || usage.bots < limits.max_bots;
    const can_create_store = limits.max_stores === -1 || usage.stores < limits.max_stores;
    const can_process_orders = limits.max_orders_per_month === -1 || usage.orders_this_month < limits.max_orders_per_month;

    return successResponse({
      subscription: {
        plan_name: plan?.name || 'Free',
        plan_slug: plan?.slug || 'free',
        is_trial: subscription?.is_trial || false,
        status: subscription?.status || 'active'
      },
      limits,
      usage,
      usage_percentages,
      can_create_bot,
      can_create_store,
      can_process_orders,
      warnings: {
        bots_near_limit: limits.max_bots !== -1 && usage_percentages.bots >= 80,
        stores_near_limit: limits.max_stores !== -1 && usage_percentages.stores >= 80,
        products_near_limit: limits.max_products_per_store !== -1 && usage_percentages.products >= 80,
        orders_near_limit: limits.max_orders_per_month !== -1 && usage_percentages.orders >= 80
      }
    });
  } catch (_error) {
    return errorResponse('Internal server error', 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createRouteHandlerSupabase();
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return errorResponse('Unauthorized', 401);
    }

    const body = await request.json();
    const action = typeof body.action === 'string' ? body.action : '';

    if (!action) {
      return errorResponse('Action is required', 400);
    }

    const profileId = await getProfileId(user.id);
    const subscriptionResult = await getActiveSubscription(profileId);

    const plan = subscriptionResult.data?.subscription_plans;
    const limits = getResolvedLimits(plan);

    const [bots, stores] = await Promise.all([getBotsCount(user.id), getStoresCount(user.id)]);

    const usage = {
      bots,
      stores
    };

    let canPerformAction = false;
    let message = '';

    switch (action) {
      case 'create_bot':
        canPerformAction = limits.max_bots === -1 || usage.bots < limits.max_bots;
        message = canPerformAction
          ? 'You can create a new bot'
          : `Bot limit reached (${usage.bots}/${limits.max_bots === -1 ? '8' : limits.max_bots}). Upgrade to Pro for unlimited bots.`;
        break;
      case 'create_store':
        canPerformAction = limits.max_stores === -1 || usage.stores < limits.max_stores;
        message = canPerformAction
          ? 'You can create a new store'
          : `Store limit reached (${usage.stores}/${limits.max_stores === -1 ? '8' : limits.max_stores}). Upgrade to Pro for unlimited stores.`;
        break;
      default:
        return errorResponse('Invalid action', 400);
    }

    return successResponse({
      can_perform_action: canPerformAction,
      message,
      current_usage: usage,
      limits,
      subscription: {
        plan_name: plan?.name || 'Free',
        plan_slug: plan?.slug || 'free',
        is_trial: subscriptionResult.data?.is_trial || false,
        status: subscriptionResult.data?.status || 'active'
      }
    });
  } catch (_error) {
    return errorResponse('Internal server error', 500);
  }
}
