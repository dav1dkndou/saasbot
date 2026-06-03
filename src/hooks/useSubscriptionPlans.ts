import { useState, useEffect, useCallback, useMemo } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';

export interface SubscriptionPlan {
  id: string;
  name: string;
  slug: string;
  price: number;
  billing_cycle: string;
  features: string[] | Record<string, unknown> | string | null;
  limits: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
}

export interface PlanDisplay {
  id: string;
  name: string;
  slug: string;
  price: number;
  features: string[];
  color: string;
  icon: string;
  description?: string;
  popular?: boolean;
}

const DEFAULT_FEATURES: Record<string, string[]> = {
  free: ['1 Bot Telegram', '50 Produk', '10.000 Transaksi/bulan', 'Biaya Platform 1%', 'Payment Gateway QRIS', 'Auto-delivery produk'],
  basic: ['1 Bot Telegram', '10.000 transaksi/bulan', 'Payment Gateway', 'Dashboard Analytics', 'Auto-delivery produk'],
  pro: ['3 Bot Telegram', 'Unlimited transaksi', 'Multi Store', 'Custom Branding']
};

const PLAN_STYLING: Record<string, { color: string; icon: string }> = {
  basic: { color: 'from-blue-500 to-blue-600', icon: '' },
  pro: { color: 'from-purple-500 to-pink-500', icon: '' }
};

const PLAN_DESCRIPTION: Record<string, string> = {
  basic: 'Perfect untuk memulai bisnis online dengan bot Telegram',
  pro: 'Solusi lengkap untuk bisnis yang berkembang pesat'
};

const SUBSCRIPTION_PLANS_CACHE_TTL_MS = 3 * 60 * 1000;

type PlansCacheSnapshot = {
  plans: SubscriptionPlan[];
  displayPlans: PlanDisplay[];
  fetchedAt: number;
};

let subscriptionPlansCache: PlansCacheSnapshot | null = null;
let subscriptionPlansPendingPromise: Promise<PlansCacheSnapshot> | null = null;

function normalizePlanSlug(slug: string): string {
  return slug.replace(/_monthly|_yearly/g, '');
}

function getDefaultFeaturesBySlug(slug: string): string[] {
  const baseSlug = normalizePlanSlug(slug);
  return DEFAULT_FEATURES[baseSlug] || ['Fitur dasar tersedia'];
}

function getPlanStylingBySlug(slug: string): { color: string; icon: string } {
  const baseSlug = normalizePlanSlug(slug);
  return PLAN_STYLING[baseSlug] || { color: 'from-gray-500 to-gray-600', icon: '' };
}

function getDescriptionBySlug(slug: string): string {
  const baseSlug = normalizePlanSlug(slug);
  return PLAN_DESCRIPTION[baseSlug] || 'Subscription plan';
}

function extractPlanFeatures(plan: SubscriptionPlan): string[] {
  const rawFeatures = plan.features;

  if (Array.isArray(rawFeatures) && rawFeatures.length > 0) {
    return rawFeatures;
  }

  if (typeof rawFeatures === 'string') {
    try {
      const parsed = JSON.parse(rawFeatures) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((item): item is string => typeof item === 'string');
      }
    } catch {
      return getDefaultFeaturesBySlug(plan.slug);
    }
  }

  return getDefaultFeaturesBySlug(plan.slug);
}

function convertToDisplayPlan(plan: SubscriptionPlan): PlanDisplay {
  const { color, icon } = getPlanStylingBySlug(plan.slug);

  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    price: plan.price,
    features: extractPlanFeatures(plan),
    color,
    icon,
    description: getDescriptionBySlug(plan.slug),
    popular: normalizePlanSlug(plan.slug) === 'pro'
  };
}

function createFallbackFreePlan(): PlanDisplay {
  return {
    id: 'free',
    name: 'Free Plan',
    slug: 'free',
    price: 0,
    features: getDefaultFeaturesBySlug('free'),
    color: 'from-slate-500 to-slate-600',
    icon: '',
    description: 'Gratis untuk memulai',
    popular: false
  };
}

export function useSubscriptionPlans() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [displayPlans, setDisplayPlans] = useState<PlanDisplay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const supabase = useMemo(() => createClientComponentClient(), []);

  const fetchPlans = useCallback(async () => {
    try {
      const now = Date.now();
      if (subscriptionPlansCache && now - subscriptionPlansCache.fetchedAt < SUBSCRIPTION_PLANS_CACHE_TTL_MS) {
        setPlans(subscriptionPlansCache.plans);
        setDisplayPlans(subscriptionPlansCache.displayPlans);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      if (!subscriptionPlansPendingPromise) {
        subscriptionPlansPendingPromise = (async () => {
          try {
            const { data, error: fetchError } = await supabase
              .from('subscription_plans')
              .select('*')
              .order('price', { ascending: true });

            if (fetchError) {
              throw new Error(fetchError.message);
            }

            const rows = ((data || []) as SubscriptionPlan[]);
            if (rows.length === 0) {
              throw new Error('No subscription plans available');
            }

            const filteredData = rows.filter((plan) => {
              if (typeof plan.is_active === 'boolean') return plan.is_active;
              return true;
            });

            if (filteredData.length === 0) {
              throw new Error('No active subscription plans available');
            }

            const snapshot: PlansCacheSnapshot = {
              plans: filteredData,
              displayPlans: filteredData.map((plan) => convertToDisplayPlan(plan)),
              fetchedAt: Date.now()
            };

            subscriptionPlansCache = snapshot;
            return snapshot;
          } finally {
            subscriptionPlansPendingPromise = null;
          }
        })();
      }

      const snapshot = await subscriptionPlansPendingPromise;
      setPlans(snapshot.plans);
      setDisplayPlans(snapshot.displayPlans);
      setError(null);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load subscription plans';
      setError(errorMessage);
      setPlans([]);
      setDisplayPlans([]);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void fetchPlans();
  }, [fetchPlans]);

  const getDefaultFeatures = (slug: string): string[] => {
    return getDefaultFeaturesBySlug(slug);
  };

  const getPlanBySlug = (slug: string): PlanDisplay | undefined => {
    return displayPlans.find((plan) => plan.slug === slug);
  };

  const getActivePlans = (): PlanDisplay[] => {
    return displayPlans.filter((plan) => plan.slug !== 'free');
  };

  const getFreePlan = (): PlanDisplay | undefined => {
    const freePlanFromDb = displayPlans.find((plan) => plan.slug === 'free');
    if (freePlanFromDb) return freePlanFromDb;

    return createFallbackFreePlan();
  };

  return {
    plans,
    displayPlans,
    loading,
    error,
    refetch: fetchPlans,
    getPlanBySlug,
    getActivePlans,
    getFreePlan,
    getDefaultFeatures
  };
}
