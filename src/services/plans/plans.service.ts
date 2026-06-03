import { createServiceRoleSupabase } from '@/lib/supabase';
import { serverCache } from '@/lib/server-cache';
import { CACHE_TTL } from '@/lib/cache-keys';
import type { SubscriptionPlan, GetPlansParams } from './types';

const CACHE_KEY = 'subscription-plans';
const TABLE_SUBSCRIPTION_PLANS = 'subscription_plans';
const DEFAULT_TRIAL_DAYS = 7;
const DEFAULT_IS_PERMANENT = false;
const DEFAULT_PLATFORM_FEE_PERCENTAGE = 0;
const DEFAULT_BADGE_COLOR = '#6B7280';

type RawSubscriptionPlan = {
  id: string;
  name: string;
  slug: string;
  price: number;
  billing_cycle: SubscriptionPlan['billing_cycle'];
  features?: string[] | null;
  limits?: SubscriptionPlan['limits'] | null;
  is_active: boolean;
  created_at: string;
  trial_days?: number | null;
  is_permanent?: boolean | null;
  platform_fee_percentage?: number | null;
  description?: string | null;
  badge_color?: string | null;
};

class PlansService {
  private mapPlan(plan: RawSubscriptionPlan): SubscriptionPlan {
    return {
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      price: plan.price,
      billing_cycle: plan.billing_cycle,
      features: plan.features || [],
      limits: plan.limits || {},
      is_active: plan.is_active,
      created_at: plan.created_at,
      trial_days: plan.trial_days ?? DEFAULT_TRIAL_DAYS,
      is_permanent: plan.is_permanent ?? DEFAULT_IS_PERMANENT,
      platform_fee_percentage:
        plan.platform_fee_percentage ?? DEFAULT_PLATFORM_FEE_PERCENTAGE,
      description: plan.description ?? null,
      badge_color: plan.badge_color ?? DEFAULT_BADGE_COLOR,
    };
  }

  async getPlans(params: GetPlansParams = {}): Promise<SubscriptionPlan[]> {
    const { forceRefresh = false } = params;

    return await serverCache.getOrSet(
      CACHE_KEY,
      async () => {
        const supabase = createServiceRoleSupabase();

        const { data: plans, error } = await supabase
          .from(TABLE_SUBSCRIPTION_PLANS)
          .select('*')
          .eq('is_active', true)
          .order('price', { ascending: true });

        if (error) {
          throw new Error(`Failed to fetch plans: ${error.message}`);
        }

        return (plans as RawSubscriptionPlan[] | null)?.map(plan => this.mapPlan(plan)) || [];
      },
      { ttl: CACHE_TTL.PLANS, forceRefresh }
    );
  }

  async invalidateCache(): Promise<void> {
    await serverCache.delete(CACHE_KEY);
  }
}

export const plansService = new PlansService();
