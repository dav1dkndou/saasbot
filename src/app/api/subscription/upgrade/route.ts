import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getUserSubscription } from '@/lib/subscription';
import { normalizePlanSlug } from '@/lib/plan-helpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type PlanData = {
  id: string;
  slug: string;
  name: string;
  price: number;
};

type CurrentSubscription = {
  id: string;
  current_period_end: string | null;
  subscription_plans: {
    id: string;
    name: string;
    price: number;
  };
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const SUBSCRIPTION_CACHE_TTL_MS = 20_000;
const PLAN_CACHE_TTL_MS = 300_000;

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

function deleteCached(key: string): void {
  cacheStore.delete(key);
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

async function getCurrentSubscription(userId: string): Promise<CurrentSubscription | null> {
  return fromCache<CurrentSubscription | null>(`subscription:upgrade:current:${userId}`, SUBSCRIPTION_CACHE_TTL_MS, async () => {
    const currentSubscription = await getUserSubscription(userId);
    if (!currentSubscription) {
      return null;
    }
    return currentSubscription as unknown as CurrentSubscription;
  });
}

async function getPlanBySlug(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  planSlug: string
): Promise<PlanData | null> {
  return fromCache<PlanData | null>(`subscription:upgrade:plan:${planSlug}`, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('subscription_plans')
      .select('id, slug, name, price')
      .eq('slug', planSlug)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return data as PlanData;
  });
}

function calculateProratedAmount(currentPeriodEndIso: string | null, priceDifference: number): number {
  const currentPeriodEnd = new Date(currentPeriodEndIso || new Date().toISOString());
  const now = new Date();
  const daysRemaining = Math.ceil((currentPeriodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const boundedDays = Math.max(0, Math.min(30, daysRemaining));
  return (priceDifference * boundedDays) / 30;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const userId = typeof body.userId === 'string' ? body.userId : '';
    const newPlanSlug = typeof body.newPlanSlug === 'string' ? body.newPlanSlug : '';
    const paymentVerified = Boolean(body.paymentVerified);

    if (!userId || !newPlanSlug) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    if (!paymentVerified) {
      return NextResponse.json({ success: false, error: 'Payment verification required for upgrade' }, { status: 403 });
    }

    const supabase = createServiceRoleSupabase();

    const currentSubscription = await getCurrentSubscription(userId);
    if (!currentSubscription) {
      return NextResponse.json({ success: false, error: 'No active subscription found' }, { status: 400 });
    }

    const newPlan = await getPlanBySlug(supabase, newPlanSlug);
    if (!newPlan) {
      return NextResponse.json({ success: false, error: 'Invalid plan' }, { status: 400 });
    }

    const currentPlan = currentSubscription.subscription_plans;

    if (currentPlan.id === newPlan.id) {
      return NextResponse.json({ success: false, error: 'Already on this plan' }, { status: 400 });
    }

    const isUpgrade = newPlan.price > currentPlan.price;
    const priceDifference = Math.abs(newPlan.price - currentPlan.price);
    const proratedAmount = isUpgrade ? calculateProratedAmount(currentSubscription.current_period_end, priceDifference) : 0;

    const nowIso = new Date().toISOString();

    const { data: updatedSubscription, error: updateError } = await supabase
      .from('user_subscriptions')
      .update({
        plan_id: newPlan.id,
        updated_at: nowIso
      })
      .eq('id', currentSubscription.id)
      .select()
      .single();

    if (updateError) {
      throw new Error('Failed to update subscription');
    }

    const normalizedSlug = normalizePlanSlug(newPlanSlug);
    const { error: profileSyncError } = await supabase
      .from('profiles')
      .update({
        subscription_plan: normalizedSlug,
        updated_at: nowIso
      })
      .eq('user_id', userId);

    if (profileSyncError) {
      logger.warn('[Upgrade] Failed to sync profile subscription_plan:', profileSyncError);
    }

    await supabase.from('notifications').insert({
      user_id: userId,
      type: 'success',
      title: isUpgrade ? 'Upgrade Berhasil! ' : 'Downgrade Berhasil ',
      message: isUpgrade
        ? `Anda telah upgrade ke ${newPlan.name}. Nikmati fitur-fitur baru!`
        : `Anda telah downgrade ke ${newPlan.name}. Perubahan akan berlaku di periode berikutnya.`,
      metadata: {
        subscription_id: currentSubscription.id,
        old_plan: currentPlan.name,
        new_plan: newPlan.name,
        prorated_amount: proratedAmount
      }
    });

    deleteCached(`subscription:upgrade:current:${userId}`);

    return NextResponse.json({
      success: true,
      subscription: updatedSubscription,
      isUpgrade,
      proratedAmount,
      message: isUpgrade
        ? `Berhasil upgrade ke ${newPlan.name}! ${proratedAmount > 0 ? `Biaya prorata: Rp ${proratedAmount.toLocaleString('id-ID')}` : ''}`
        : `Berhasil downgrade ke ${newPlan.name}. Perubahan akan berlaku di periode berikutnya.`
    });
  } catch (error) {
    logger.error('Upgrade subscription error:', error);
    return NextResponse.json({ success: false, error: 'Failed to upgrade subscription' }, { status: 500 });
  }
}
