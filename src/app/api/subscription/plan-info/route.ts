import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { getServerUser } from '@/lib/supabase-server';
import { initSupabaseQueryBuilder } from '@/lib/supabase-query-builder';
import { successResponse, errorResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type ProfileData = {
  id: string;
  subscription_plan: string;
};

type SubscriptionData = {
  id: string;
  status: string;
  current_period_end: string;
  is_trial: boolean;
  plan_id: string;
};

type PlanData = {
  id: string;
  name: string;
  slug: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const PROFILE_CACHE_TTL_MS = 30_000;
const SUBSCRIPTION_CACHE_TTL_MS = 20_000;
const PLANS_CACHE_TTL_MS = 300_000;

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

function getPlanDisplayName(slug: string): string {
  const names: Record<string, string> = {
    pro: 'Pro',
    pro_monthly: 'Pro Monthly',
    pro_yearly: 'Pro Yearly',
    basic: 'Basic',
    basic_monthly: 'Basic Monthly',
    basic_yearly: 'Basic Yearly',
    free: 'Free'
  };
  return names[slug] || slug;
}

function getPlanTier(slug: string): string {
  if (!slug) {
    return 'free';
  }
  if (slug.includes('pro')) {
    return 'pro';
  }
  if (slug.includes('basic')) {
    return 'basic';
  }
  return 'free';
}

async function getProfileByUserId(userId: string): Promise<ProfileData | null> {
  return fromCache<ProfileData | null>(`subscription:plan-info:profile:${userId}`, PROFILE_CACHE_TTL_MS, async () => {
    const qb = initSupabaseQueryBuilder();
    const profileResult = await qb.getUserProfile(userId);

    if (profileResult.error || !profileResult.data) {
      return null;
    }

    return profileResult.data as unknown as ProfileData;
  });
}

async function getSubscriptionByUserId(userId: string): Promise<SubscriptionData | null> {
  return fromCache<SubscriptionData | null>(`subscription:plan-info:subscription:${userId}`, SUBSCRIPTION_CACHE_TTL_MS, async () => {
    const qb = initSupabaseQueryBuilder();
    const subResult = await qb.getUserSubscription(userId);

    if (subResult.error || !subResult.data) {
      return null;
    }

    return subResult.data as unknown as SubscriptionData;
  });
}

async function getAllPlans(): Promise<PlanData[]> {
  return fromCache<PlanData[]>('subscription:plan-info:plans', PLANS_CACHE_TTL_MS, async () => {
    const qb = initSupabaseQueryBuilder();
    const plansResult = await qb.getSubscriptionPlans();
    const plans = plansResult.data || [];
    return plans as unknown as PlanData[];
  });
}

export async function GET(_request: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return errorResponse('Unauthorized', 401);
    }

    logger.dev('[PlanInfo] Fetching plan info for user:', user.id);

    const profile = await getProfileByUserId(user.id);
    if (!profile) {
      return successResponse({
        plan: null,
        plan_name: 'Free',
        plan_tier: 'free'
      });
    }

    const subscription = await getSubscriptionByUserId(user.id);
    if (!subscription) {
      const planSlug = profile.subscription_plan || 'free';
      return successResponse({
        plan: null,
        plan_name: getPlanDisplayName(planSlug),
        plan_slug: planSlug,
        plan_tier: getPlanTier(planSlug)
      });
    }

    const plans = await getAllPlans();
    const plan = plans.find(p => p.id === subscription.plan_id);

    if (!plan) {
      return successResponse({
        plan: null,
        plan_name: 'Free',
        plan_tier: 'free'
      });
    }

    return successResponse({
      plan: {
        id: plan.id,
        name: plan.name,
        slug: plan.slug,
        tier: getPlanTier(plan.slug)
      },
      plan_name: plan.name,
      plan_slug: plan.slug,
      plan_tier: getPlanTier(plan.slug),
      subscription: {
        status: subscription.status,
        current_period_end: subscription.current_period_end,
        is_trial: subscription.is_trial
      }
    });
  } catch (error) {
    logger.error('[PlanInfo] Error:', error);
    return errorResponse('Internal server error', 500);
  }
}
