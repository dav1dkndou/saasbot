import { logger } from './logger';
import { SupabaseClient } from '@supabase/supabase-js';

export interface PlanLimits {
  bots: number;
  products: number;
  transactions: number;
  stores: number;
}

export interface PlanPermissions {
  can_withdraw: boolean;
  can_auto_renew: boolean;
  is_permanent: boolean;
  platform_fee_percentage: number;
}

export interface UserPlanInfo {
  planSlug: string;
  limits: PlanLimits;
  permissions: PlanPermissions;
}

export interface EnforcementResult {
  allowed: boolean;
  error?: string;
  currentCount?: number;
  limit?: number;
}

const DEFAULT_LIMITS: PlanLimits = {
  bots: 1,
  products: 10,
  transactions: 10000,
  stores: 1
};

const DEFAULT_PERMISSIONS: PlanPermissions = {
  can_withdraw: true,
  can_auto_renew: false,
  is_permanent: false,
  platform_fee_percentage: 1
};

interface DBLimits {
  bots?: number;
  max_bots?: number;
  products?: number;
  max_products?: number;
  transactions?: number;
  transactions_per_month?: number;
  max_transactions_per_month?: number;
  stores?: number;
  max_stores?: number;
}

type ProfileRow = {
  subscription_plan: string | null;
};

type SubscriptionPlanRow = {
  limits: unknown;
  can_withdraw: boolean | null;
  can_auto_renew: boolean | null;
  is_permanent: boolean | null;
  platform_fee_percentage: number | null;
};

type StoreRow = { id: string };

type MonthlyRange = {
  start: string;
  end: string;
};

const USER_PLAN_NOT_FOUND_ERROR = 'User plan not found';

function parseLimits(limits: unknown): DBLimits {
  if (typeof limits === 'string') {
    try {
      return JSON.parse(limits) as DBLimits;
    } catch (error) {
      logger.error('[PlanEnforcement] Failed to parse limits JSON:', error);
      return {};
    }
  }

  return (limits as DBLimits) || {};
}

function resolvePlanLimits(dbLimits: DBLimits): PlanLimits {
  return {
    bots: dbLimits.bots ?? dbLimits.max_bots ?? DEFAULT_LIMITS.bots,
    products: dbLimits.products ?? dbLimits.max_products ?? DEFAULT_LIMITS.products,
    transactions:
      dbLimits.transactions ??
      dbLimits.transactions_per_month ??
      dbLimits.max_transactions_per_month ??
      DEFAULT_LIMITS.transactions,
    stores: dbLimits.stores ?? dbLimits.max_stores ?? DEFAULT_LIMITS.stores
  };
}

function buildMonthlyRange(date = new Date()): MonthlyRange {
  return {
    start: new Date(date.getFullYear(), date.getMonth(), 1).toISOString(),
    end: new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59).toISOString()
  };
}

function evaluateLimit(currentCount: number, limit: number, errorMessage: string): EnforcementResult {
  if (limit !== -1 && currentCount >= limit) {
    return {
      allowed: false,
      error: errorMessage,
      currentCount,
      limit
    };
  }

  return {
    allowed: true,
    currentCount,
    limit
  };
}

async function getUserStoreIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data: stores } = await supabase
    .from('stores')
    .select('id')
    .eq('user_id', userId);

  return ((stores || []) as StoreRow[]).map((store) => store.id);
}

async function countUserBots(supabase: SupabaseClient, userId: string): Promise<number> {
  const { count } = await supabase
    .from('bots')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  return count || 0;
}

async function countProductsByStoreIds(supabase: SupabaseClient, storeIds: string[]): Promise<number> {
  if (storeIds.length === 0) {
    return 0;
  }

  const { count } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .in('store_id', storeIds);

  return count || 0;
}

async function countMonthlyTransactionsByStoreIds(supabase: SupabaseClient, storeIds: string[]): Promise<number> {
  if (storeIds.length === 0) {
    return 0;
  }

  const { start, end } = buildMonthlyRange();
  const { count } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .in('store_id', storeIds)
    .gte('created_at', start)
    .lte('created_at', end);

  return count || 0;
}

export async function getUserPlanInfo(
  supabase: SupabaseClient,
  userId: string
): Promise<UserPlanInfo | null> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('subscription_plan')
    .eq('user_id', userId)
    .single<ProfileRow>();

  if (profileError || !profile) {
    logger.warn('[PlanEnforcement] Profile not found:', profileError);
    return null;
  }

  const planSlug = profile.subscription_plan || 'free';
  logger.dev('[PlanEnforcement] User plan slug:', planSlug);

  const { data: plan, error: planError } = await supabase
    .from('subscription_plans')
    .select('limits, can_withdraw, can_auto_renew, is_permanent, platform_fee_percentage')
    .eq('slug', planSlug)
    .single<SubscriptionPlanRow>();

  if (planError || !plan) {
    logger.warn('[PlanEnforcement] Plan not found for slug:', planSlug, planError);
    return {
      planSlug,
      limits: DEFAULT_LIMITS,
      permissions: DEFAULT_PERMISSIONS
    };
  }

  const dbLimits = parseLimits(plan.limits);
  const resolvedLimits = resolvePlanLimits(dbLimits);

  logger.dev('[PlanEnforcement] Resolved limits:', {
    planSlug,
    dbLimits,
    transactionLimit: resolvedLimits.transactions,
    isUnlimited: resolvedLimits.transactions === -1
  });

  return {
    planSlug,
    limits: resolvedLimits,
    permissions: {
      can_withdraw: plan.can_withdraw ?? DEFAULT_PERMISSIONS.can_withdraw,
      can_auto_renew: plan.can_auto_renew ?? DEFAULT_PERMISSIONS.can_auto_renew,
      is_permanent: plan.is_permanent ?? DEFAULT_PERMISSIONS.is_permanent,
      platform_fee_percentage: plan.platform_fee_percentage ?? DEFAULT_PERMISSIONS.platform_fee_percentage
    }
  };
}

export async function canCreateBot(
  supabase: SupabaseClient,
  userId: string
): Promise<EnforcementResult> {
  const planInfo = await getUserPlanInfo(supabase, userId);

  if (!planInfo) {
    return { allowed: false, error: USER_PLAN_NOT_FOUND_ERROR };
  }

  const { count, error } = await supabase
    .from('bots')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  if (error) {
    return { allowed: false, error: 'Failed to count bots' };
  }

  const currentCount = count || 0;
  const limit = planInfo.limits.bots;

  return evaluateLimit(currentCount, limit, `Limit bot tercapai (${currentCount}/${limit}). Upgrade plan untuk menambah bot.`);
}

export async function canCreateProduct(
  supabase: SupabaseClient,
  userId: string
): Promise<EnforcementResult> {
  const planInfo = await getUserPlanInfo(supabase, userId);

  if (!planInfo) {
    return { allowed: false, error: USER_PLAN_NOT_FOUND_ERROR };
  }

  const storeIds = await getUserStoreIds(supabase, userId);

  if (storeIds.length === 0) {
    return { allowed: true, currentCount: 0, limit: planInfo.limits.products };
  }

  const { count, error } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .in('store_id', storeIds);

  if (error) {
    return { allowed: false, error: 'Failed to count products' };
  }

  const currentCount = count || 0;
  const limit = planInfo.limits.products;

  return evaluateLimit(currentCount, limit, `Limit produk tercapai (${currentCount}/${limit}). Upgrade plan untuk menambah produk.`);
}

export async function canCreateTransaction(
  supabase: SupabaseClient,
  userId: string
): Promise<EnforcementResult> {
  const planInfo = await getUserPlanInfo(supabase, userId);

  if (!planInfo) {
    return { allowed: false, error: USER_PLAN_NOT_FOUND_ERROR };
  }

  const storeIds = await getUserStoreIds(supabase, userId);

  if (storeIds.length === 0) {
    return { allowed: true, currentCount: 0, limit: planInfo.limits.transactions };
  }

  const currentCount = await countMonthlyTransactionsByStoreIds(supabase, storeIds);
  const limit = planInfo.limits.transactions;

  return evaluateLimit(
    currentCount,
    limit,
    `Limit transaksi bulan ini tercapai (${currentCount}/${limit}). Upgrade plan untuk lebih banyak transaksi.`
  );
}

export async function canWithdraw(
  supabase: SupabaseClient,
  userId: string
): Promise<EnforcementResult> {
  const planInfo = await getUserPlanInfo(supabase, userId);

  if (!planInfo) {
    return { allowed: false, error: USER_PLAN_NOT_FOUND_ERROR };
  }

  if (!planInfo.permissions.can_withdraw) {
    return {
      allowed: false,
      error: `Plan ${planInfo.planSlug} tidak mengizinkan withdrawal. Upgrade plan untuk fitur withdrawal.`
    };
  }

  return { allowed: true };
}

export async function canEnableAutoRenew(
  supabase: SupabaseClient,
  userId: string
): Promise<EnforcementResult> {
  const planInfo = await getUserPlanInfo(supabase, userId);

  if (!planInfo) {
    return { allowed: false, error: USER_PLAN_NOT_FOUND_ERROR };
  }

  if (!planInfo.permissions.can_auto_renew) {
    return {
      allowed: false,
      error: `Plan ${planInfo.planSlug} tidak mendukung auto-renewal.`
    };
  }

  return { allowed: true };
}

export async function getUserUsageSummary(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  bots: { current: number; limit: number };
  products: { current: number; limit: number };
  transactions: { current: number; limit: number };
  permissions: PlanPermissions;
} | null> {
  const planInfo = await getUserPlanInfo(supabase, userId);

  if (!planInfo) {
    return null;
  }

  const [botCount, storeIds] = await Promise.all([
    countUserBots(supabase, userId),
    getUserStoreIds(supabase, userId)
  ]);

  const [productCount, transactionCount] = await Promise.all([
    countProductsByStoreIds(supabase, storeIds),
    countMonthlyTransactionsByStoreIds(supabase, storeIds)
  ]);

  return {
    bots: { current: botCount, limit: planInfo.limits.bots },
    products: { current: productCount, limit: planInfo.limits.products },
    transactions: { current: transactionCount, limit: planInfo.limits.transactions },
    permissions: planInfo.permissions
  };
}
