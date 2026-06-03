import { NextRequest } from 'next/server';
import { getUserSubscription, getUserUsage } from '@/lib/subscription';
import { serverCache } from '@/lib/server-cache';
import { CACHE_TTL } from '@/lib/cache-keys';
import { successResponse, errorResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type UsageData = {
  transactions_count: number;
  bots_created: number;
  api_calls_count: number;
  storage_used_mb: number;
};

type SubscriptionPlanData = {
  name: string;
  slug: string;
  price: number;
  limits: unknown;
  features: unknown;
};

type SubscriptionData = {
  id: string;
  status: string;
  is_trial: boolean;
  trial_ends_at: string | null;
  next_billing_date: string | null;
  auto_renew: boolean;
  subscription_plans: SubscriptionPlanData;
};

type Limits = {
  bots: number;
  transactions: number;
  transactions_per_month: number;
  [key: string]: unknown;
};

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return value as Record<string, unknown>;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function normalizeLimits(rawLimits: unknown, planSlug: string): Limits {
  const raw = toRecord(rawLimits);
  const basePlanSlug = planSlug.replace('_monthly', '').replace('_yearly', '');

  const transactionLimit =
    raw.transactions !== undefined
      ? toNumber(raw.transactions, basePlanSlug === 'pro' ? -1 : 10000)
      : raw.transactions_per_month !== undefined
        ? toNumber(raw.transactions_per_month, basePlanSlug === 'pro' ? -1 : 10000)
        : basePlanSlug === 'pro'
          ? -1
          : 10000;

  const botLimit = raw.bots !== undefined ? toNumber(raw.bots, basePlanSlug === 'pro' ? 3 : 1) : basePlanSlug === 'pro' ? 3 : 1;

  return {
    ...raw,
    bots: botLimit,
    transactions: transactionLimit,
    transactions_per_month: transactionLimit
  };
}

function getEmptySubscriptionResponse(usage: UsageData) {
  const freeBotLimit = 1;
  const freeTransactionLimit = 25;
  const transactionUsagePercent = freeTransactionLimit > 0 ? (usage.transactions_count / freeTransactionLimit) * 100 : 100;
  const botUsagePercent = freeBotLimit > 0 ? (usage.bots_created / freeBotLimit) * 100 : 100;

  return {
    hasSubscription: false,
    message: 'No active subscription - subscribe to use features',
    subscription: {
      id: null,
      status: 'inactive',
      plan: {
        name: 'Free',
        slug: 'free',
        price: 0,
        features: {},
        limits: { bots: freeBotLimit, transactions: freeTransactionLimit }
      },
      trial: {
        isActive: false,
        endsAt: null,
        daysRemaining: 0
      },
      billing: {
        nextDate: null,
        daysUntilBilling: 0,
        autoRenew: false
      }
    },
    usage: {
      transactions: {
        current: usage.transactions_count,
        limit: freeTransactionLimit,
        percentage: transactionUsagePercent,
        isApproachingLimit: transactionUsagePercent > 80
      },
      bots: {
        current: usage.bots_created,
        limit: freeBotLimit,
        percentage: botUsagePercent,
        isApproachingLimit: botUsagePercent > 80
      },
      apiCalls: { current: 0, limit: 0, percentage: 0 },
      storage: { current: 0, limit: 0, percentage: 0 }
    },
    warnings: {
      trialEndingSoon: false,
      approachingTransactionLimit: transactionUsagePercent > 80,
      approachingBotLimit: botUsagePercent > 80,
      billingDueSoon: false
    }
  };
}

function getDaysBetween(now: Date, target: Date | null): number {
  if (!target) {
    return 0;
  }
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const forceRefresh = searchParams.get('refresh') === 'true';

    if (!userId) {
      return errorResponse('Missing userId parameter', 400);
    }

    const cacheKey = `subscription:status:${userId}`;

    const [subscriptionRaw, usageRaw] = await serverCache.getOrSet(
      cacheKey,
      async () => Promise.all([getUserSubscription(userId), getUserUsage(userId)]),
      { ttl: CACHE_TTL.SUBSCRIPTION, forceRefresh }
    );

    const usage = (usageRaw || {
      transactions_count: 0,
      bots_created: 0,
      api_calls_count: 0,
      storage_used_mb: 0
    }) as UsageData;

    if (!subscriptionRaw) {
      return successResponse(getEmptySubscriptionResponse(usage));
    }

    const subscription = subscriptionRaw as SubscriptionData;
    const plan = subscription.subscription_plans;
    const features = toRecord(plan.features);
    const limits = normalizeLimits(plan.limits, plan.slug || 'basic');

    const now = new Date();
    const trialEndsAt = subscription.trial_ends_at ? new Date(subscription.trial_ends_at) : null;
    const nextBillingDate = subscription.next_billing_date ? new Date(subscription.next_billing_date) : null;

    const isTrialActive = subscription.is_trial && subscription.status === 'active';
    const daysUntilTrialEnd = isTrialActive ? getDaysBetween(now, trialEndsAt) : 0;
    const daysUntilBilling = getDaysBetween(now, nextBillingDate);

    const transactionLimit = toNumber(limits.transactions_per_month, 0);
    const botLimit = toNumber(limits.bots, 0);

    const transactionUsagePercent = transactionLimit === -1 ? 0 : transactionLimit > 0 ? (usage.transactions_count / transactionLimit) * 100 : 100;
    const botUsagePercent = botLimit === -1 ? 0 : botLimit > 0 ? (usage.bots_created / botLimit) * 100 : 100;

    const isApproachingTransactionLimit = transactionUsagePercent > 80;
    const isApproachingBotLimit = botUsagePercent > 80;

    return successResponse({
      hasSubscription: true,
      subscription: {
        id: subscription.id,
        status: subscription.status,
        plan: {
          name: plan.name,
          slug: plan.slug,
          price: plan.price,
          features,
          limits
        },
        trial: {
          isActive: isTrialActive,
          endsAt: trialEndsAt,
          daysRemaining: daysUntilTrialEnd
        },
        billing: {
          nextDate: nextBillingDate,
          daysUntilBilling,
          autoRenew: subscription.auto_renew
        }
      },
      usage: {
        transactions: {
          current: usage.transactions_count,
          limit: transactionLimit,
          percentage: transactionUsagePercent,
          isApproachingLimit: isApproachingTransactionLimit
        },
        bots: {
          current: usage.bots_created,
          limit: botLimit,
          percentage: botUsagePercent,
          isApproachingLimit: isApproachingBotLimit
        },
        apiCalls: {
          current: usage.api_calls_count,
          limit: -1,
          percentage: 0
        },
        storage: {
          current: usage.storage_used_mb,
          limit: -1,
          percentage: 0
        }
      },
      warnings: {
        trialEndingSoon: isTrialActive && daysUntilTrialEnd <= 2,
        approachingTransactionLimit: isApproachingTransactionLimit,
        approachingBotLimit: isApproachingBotLimit,
        billingDueSoon: daysUntilBilling <= 3 && daysUntilBilling > 0
      }
    });
  } catch (_error) {
    return errorResponse('Failed to get subscription status', 500);
  }
}
