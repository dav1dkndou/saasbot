'use client';

import { useAuth } from '@/contexts/auth/providers/AuthProvider';
import {
  useTransactionLimitsQuery,
  useCheckTransactionLimit,
  TransactionCheckResult
} from '@/features/subscription';

type PlanTier = 'basic' | 'pro' | 'other';

function getBasePlanSlug(slug: string | undefined): string {
  return (slug || 'free').replace(/_monthly|_yearly/g, '');
}

function getPlanTier(slug: string | undefined): PlanTier {
  const baseSlug = getBasePlanSlug(slug);
  if (baseSlug === 'basic') {
    return 'basic';
  }
  if (baseSlug === 'pro') {
    return 'pro';
  }
  return 'other';
}

function getRemainingTransactions(limit: number, used: number): number | 'unlimited' {
  if (limit === -1) {
    return 'unlimited';
  }
  return Math.max(0, limit - used);
}

export function useTransactionLimits() {
  const { user } = useAuth();

  const {
    data,
    isLoading: loading,
    error: queryError,
    refetch,
  } = useTransactionLimitsQuery(user?.id);

  const checkLimitMutation = useCheckTransactionLimit();
  const error = queryError?.message || null;

  const limit = data?.limits.max_transactions_per_month ?? 10000;
  const usage = data?.usage.transactions_this_month ?? 0;
  const planSlug = data?.subscription.plan_slug ?? 'free';
  const planTier = getPlanTier(data?.subscription.plan_slug);
  const isUnlimited = limit === -1;
  const remainingTransactions = getRemainingTransactions(limit, usage);

  const checkTransactionLimit = async (): Promise<TransactionCheckResult | null> => {
    if (!user?.id) return null;

    try {
      return await checkLimitMutation.mutateAsync({
        userId: user.id,
        action: 'process_transaction'
      });
    } catch {
      return null;
    }
  };

  const refresh = async () => {
    await refetch();
  };

  return {
    data: data || null,
    loading,
    error,
    refresh,
    checkTransactionLimit,

    canProcessTransaction: data?.can_process_transaction ?? true,
    transactionsThisMonth: usage,
    transactionLimit: limit,
    usagePercentage: data?.usage_percentage ?? 0,
    isNearLimit: data?.warning.near_limit ?? false,
    isAtLimit: data?.warning.at_limit ?? false,
    planName: data?.subscription.plan_name ?? 'Free',
    planSlug,
    isBasicPlan: planTier === 'basic',
    isProPlan: planTier === 'pro',
    isUnlimited,
    remainingTransactions
  };
}
