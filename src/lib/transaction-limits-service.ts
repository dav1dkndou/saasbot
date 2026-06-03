import { createServiceRoleSupabase } from '@/lib/supabase';
import { getProfileId } from '@/lib/profile-utils';
import { measureSupabaseQuery } from '@/lib/observability/endpoint-metrics';

export interface TransactionLimitsOverview {
  subscription: {
    plan_name: string;
    plan_slug: string;
    is_trial: boolean;
    status: string;
  };
  limits: {
    max_transactions_per_month: number;
  };
  usage: {
    transactions_this_month: number;
  };
  usage_percentage: number;
  can_process_transaction: boolean;
  warning: {
    near_limit: boolean;
    at_limit: boolean;
  };
  message: string;
}

export interface TransactionLimitCheckResult {
  allowed: boolean;
  action: string;
  current_usage: number;
  limit: number;
  remaining: string | number;
  message: string;
  upgrade_required: boolean;
}

type PlanInfo = {
  name: string;
  slug: string;
  limits: Record<string, unknown> | null;
};

type SubscriptionWithPlan = {
  status: string;
  is_trial: boolean;
  subscription_plans: PlanInfo | PlanInfo[] | null;
};

type MonthRange = {
  startDate: string;
  endDate: string;
};

type LoadedTransactionContext = {
  subscription: SubscriptionWithPlan | null;
  maxTransactions: number;
  transactionsThisMonth: number;
  plan: PlanInfo | null;
};

type UsageView = {
  usagePercentage: number;
  canProcess: boolean;
};

const UNLIMITED_TRANSACTIONS = -1;
const DEFAULT_BASIC_MONTHLY_LIMIT = 10000;
const BASIC_PLAN_FALLBACK_SLUG = 'basic';

function normalizePlan(
  plan: SubscriptionWithPlan['subscription_plans']
): PlanInfo | null {
  if (!plan) return null;
  if (Array.isArray(plan)) {
    return plan[0] || null;
  }
  return plan;
}

function normalizeBasePlanSlug(planSlug: string): string {
  return String(planSlug || '').replace('_monthly', '').replace('_yearly', '');
}

function extractConfiguredTransactionLimit(limits: Record<string, unknown> | null): number | null {
  const normalizedLimits = limits || {};
  const raw = normalizedLimits.transactions ?? normalizedLimits.transactions_per_month;

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }

  return null;
}

function extractMaxTransactions(planSlug: string, limits: Record<string, unknown> | null): number {
  const configuredLimit = extractConfiguredTransactionLimit(limits);
  if (configuredLimit !== null) {
    return configuredLimit;
  }

  const basePlanSlug = normalizeBasePlanSlug(planSlug);
  if (basePlanSlug === 'pro') return UNLIMITED_TRANSACTIONS;
  return DEFAULT_BASIC_MONTHLY_LIMIT;
}

function getMonthRange(): MonthRange {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  return {
    startDate: startOfMonth.toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10)
  };
}

function calculateUsage(maxTransactions: number, transactionsThisMonth: number): UsageView {
  const usagePercentage =
    maxTransactions === UNLIMITED_TRANSACTIONS
      ? 0
      : maxTransactions > 0
        ? (transactionsThisMonth / maxTransactions) * 100
        : 0;

  return {
    usagePercentage,
    canProcess: maxTransactions === UNLIMITED_TRANSACTIONS || transactionsThisMonth < maxTransactions
  };
}

function buildUsageMessage(maxTransactions: number, transactionsThisMonth: number, canProcess: boolean): string {
  if (!canProcess) {
    return `Transaction limit reached (${transactionsThisMonth}/${maxTransactions}). Upgrade to Pro for unlimited transactions.`;
  }

  if (maxTransactions === UNLIMITED_TRANSACTIONS) {
    return 'You can process unlimited more transactions this month';
  }

  const remaining = Math.max(0, maxTransactions - transactionsThisMonth);
  return `You can process ${remaining} more transactions this month`;
}

function isBasicPlan(planSlug: string | undefined): boolean {
  return normalizeBasePlanSlug(planSlug || BASIC_PLAN_FALLBACK_SLUG).includes('basic');
}

async function getTransactionsThisMonth(supabase: ReturnType<typeof createServiceRoleSupabase>, authUserId: string): Promise<number> {
  const { data: userBotsRaw } = await measureSupabaseQuery('bots', () =>
    supabase.from('bots').select('id').eq('user_id', authUserId)
  );

  const userBots = (userBotsRaw || []) as Array<{ id: string }>;
  if (userBots.length === 0) {
    return 0;
  }

  const botIds = userBots.map((bot) => bot.id);
  const { startDate, endDate } = getMonthRange();
  const { data: usageRowsRaw } = await measureSupabaseQuery('bot_usage', () =>
    supabase
      .from('bot_usage')
      .select('count')
      .in('bot_id', botIds)
      .eq('usage_type', 'order_processed')
      .gte('date', startDate)
      .lte('date', endDate)
  );

  const usageRows = (usageRowsRaw || []) as Array<{ count: number | null }>;
  if (usageRows.length === 0) {
    return 0;
  }

  return usageRows.reduce((total, record) => total + Number(record.count || 0), 0);
}

async function loadSubscriptionAndUsage(authUserId: string): Promise<LoadedTransactionContext> {
  const supabase = createServiceRoleSupabase();
  const profileId = await getProfileId(authUserId);

  const { data: subscriptionRaw } = await measureSupabaseQuery('user_subscriptions', () =>
    supabase
      .from('user_subscriptions')
      .select(
        `
      status,
      is_trial,
      subscription_plans!inner(name, slug, limits)
    `
      )
      .eq('user_id', profileId)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
  );

  const subscription = (subscriptionRaw || null) as SubscriptionWithPlan | null;

  if (!subscription) {
    return {
      subscription: null,
      maxTransactions: 0,
      transactionsThisMonth: 0,
      plan: null
    };
  }

  const normalizedPlan = normalizePlan(subscription.subscription_plans);
  const planSlug = normalizedPlan?.slug || BASIC_PLAN_FALLBACK_SLUG;
  const maxTransactions = extractMaxTransactions(planSlug, normalizedPlan?.limits || null);
  const transactionsThisMonth = await getTransactionsThisMonth(supabase, authUserId);

  return {
    subscription,
    maxTransactions,
    transactionsThisMonth,
    plan: normalizedPlan
  };
}

export async function getTransactionLimitsOverview(authUserId: string): Promise<TransactionLimitsOverview> {
  const { subscription, maxTransactions, transactionsThisMonth, plan } = await loadSubscriptionAndUsage(authUserId);

  if (!subscription) {
    return {
      subscription: {
        plan_name: 'Free',
        plan_slug: 'free',
        is_trial: false,
        status: 'inactive'
      },
      limits: { max_transactions_per_month: 0 },
      usage: { transactions_this_month: 0 },
      usage_percentage: 0,
      can_process_transaction: false,
      warning: { near_limit: false, at_limit: true },
      message: 'Tidak ada subscription aktif. Silakan berlangganan untuk menggunakan fitur.'
    };
  }

  const { usagePercentage, canProcess } = calculateUsage(maxTransactions, transactionsThisMonth);

  return {
    subscription: {
      plan_name: plan?.name || 'Free',
      plan_slug: plan?.slug || 'free',
      is_trial: subscription.is_trial || false,
      status: subscription.status || 'active'
    },
    limits: {
      max_transactions_per_month: maxTransactions
    },
    usage: {
      transactions_this_month: transactionsThisMonth
    },
    usage_percentage: usagePercentage,
    can_process_transaction: canProcess,
    warning: {
      near_limit: maxTransactions !== UNLIMITED_TRANSACTIONS && usagePercentage >= 80,
      at_limit: !canProcess
    },
    message: buildUsageMessage(maxTransactions, transactionsThisMonth, canProcess)
  };
}

export async function checkTransactionLimitAction(
  authUserId: string,
  action: string = 'process_transaction'
): Promise<TransactionLimitCheckResult> {
  const { subscription, maxTransactions, transactionsThisMonth, plan } = await loadSubscriptionAndUsage(authUserId);

  if (!subscription) {
    return {
      allowed: true,
      action,
      current_usage: 0,
      limit: DEFAULT_BASIC_MONTHLY_LIMIT,
      remaining: DEFAULT_BASIC_MONTHLY_LIMIT,
      message: 'Using default Basic plan limits',
      upgrade_required: false
    };
  }

  const { canProcess } = calculateUsage(maxTransactions, transactionsThisMonth);

  return {
    allowed: canProcess,
    action,
    current_usage: transactionsThisMonth,
    limit: maxTransactions,
    remaining: maxTransactions === UNLIMITED_TRANSACTIONS ? 'unlimited' : Math.max(0, maxTransactions - transactionsThisMonth),
    message: buildUsageMessage(maxTransactions, transactionsThisMonth, canProcess),
    upgrade_required: !canProcess && isBasicPlan(plan?.slug)
  };
}
