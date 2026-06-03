﻿import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { normalizePlanSlug } from '@/lib/plan-helpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type ProfileRef = {
  id: string;
};

type PlanRef = {
  id: string;
  name: string;
  slug: string;
  billing_cycle: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const PROFILE_CACHE_TTL_MS = 60_000;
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

async function fromCache<T>(key: string, ttlMs: number, resolver: () => Promise<T>): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== null) {
    return cached;
  }
  const value = await resolver();
  setCached(key, value, ttlMs);
  return value;
}

export async function POST(request: NextRequest) {
  try {
    const { userId, planSlug, transactionId, invoice } = await request.json();

    logger.dev('[SubscriptionActivation] Activating subscription:', {
      userId,
      planSlug,
      transactionId,
      invoice
    });

    if (!userId || !planSlug || !transactionId) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const profileCacheKey = `subscription:profile:${userId}`;
    const planCacheKey = `subscription:plan:${planSlug}`;

    const profile = await fromCache<ProfileRef | null>(profileCacheKey, PROFILE_CACHE_TTL_MS, async () => {
      const { data, error } = await supabase.from('profiles').select('id').eq('user_id', userId).single();
      if (error || !data) {
        return null;
      }
      return data as ProfileRef;
    });

    if (!profile) {
      return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 400 });
    }

    const plan = await fromCache<PlanRef | null>(planCacheKey, PLAN_CACHE_TTL_MS, async () => {
      const { data, error } = await supabase.from('subscription_plans').select('id, name, slug, billing_cycle').eq('slug', planSlug).single();
      if (error || !data) {
        return null;
      }
      return data as PlanRef;
    });

    if (!plan) {
      return NextResponse.json({ success: false, error: 'Plan not found' }, { status: 400 });
    }

    const { data: existingSubscriptions } = await supabase.from('user_subscriptions').select('*').eq('user_id', profile.id).eq('status', 'active').order('updated_at', { ascending: false }).limit(1);

    const existingSubscription = existingSubscriptions?.[0] || null;

    const periodDays = plan.billing_cycle === 'yearly' ? 365 : 30;
    const periodEnd = new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    let subscriptionId = null;

    if (existingSubscription) {
      logger.dev('[SubscriptionActivation] Updating existing subscription:', existingSubscription.id);

      const { error: deactivateError } = await supabase.from('user_subscriptions').update({ status: 'cancelled', updated_at: nowIso }).eq('user_id', profile.id).eq('status', 'active').neq('id', existingSubscription.id);

      if (deactivateError) {
        logger.warn('[SubscriptionActivation] Warning: Could not deactivate old subscriptions:', deactivateError);
      }

      const { data: updatedSubscription, error: updateError } = await supabase
        .from('user_subscriptions')
        .update({
          plan_id: plan.id,
          status: 'active',
          current_period_start: nowIso,
          current_period_end: periodEnd,
          is_trial: false,
          trial_started_at: null,
          trial_ends_at: null,
          converted_from_trial: existingSubscription.is_trial || false,
          next_billing_date: periodEnd,
          payment_gateway_subscription_id: invoice,
          last_payment_attempt: nowIso,
          payment_failure_count: 0,
          updated_at: nowIso
        })
        .eq('id', existingSubscription.id)
        .select()
        .single();

      if (updateError) {
        logger.error('[SubscriptionActivation] Subscription update error:', updateError);
        return NextResponse.json({ success: false, error: 'Failed to update subscription' }, { status: 500 });
      }

      subscriptionId = updatedSubscription.id;
    } else {
      logger.dev('[SubscriptionActivation] Creating new subscription');

      const { data: newSubscription, error: createError } = await supabase
        .from('user_subscriptions')
        .insert({
          user_id: profile.id,
          plan_id: plan.id,
          status: 'active',
          current_period_start: nowIso,
          current_period_end: periodEnd,
          is_trial: false,
          trial_started_at: null,
          trial_ends_at: null,
          converted_from_trial: false,
          next_billing_date: periodEnd,
          payment_gateway_subscription_id: invoice,
          last_payment_attempt: nowIso,
          payment_failure_count: 0,
          auto_renew: true
        })
        .select()
        .single();

      if (createError) {
        logger.error('[SubscriptionActivation] Subscription creation error:', createError);
        return NextResponse.json({ success: false, error: 'Failed to create subscription' }, { status: 500 });
      }

      subscriptionId = newSubscription.id;
    }

    logger.dev('[SubscriptionActivation] Subscription activated successfully:', subscriptionId);

    logger.dev('[SubscriptionActivation] Syncing profile subscription info...');

    const normalizedSlug = normalizePlanSlug(planSlug);

    let profileUpdateSuccess = false;
    let profileUpdateAttempts = 0;
    const maxProfileUpdateAttempts = 3;

    while (!profileUpdateSuccess && profileUpdateAttempts < maxProfileUpdateAttempts) {
      profileUpdateAttempts++;
      logger.dev(`[SubscriptionActivation] Profile update attempt ${profileUpdateAttempts}/${maxProfileUpdateAttempts}`);

      const { data: updatedProfile, error: profileUpdateError } = await supabase
        .from('profiles')
        .update({
          subscription_plan: normalizedSlug,
          subscription_status: 'active',
          subscription_expires_at: periodEnd,
          updated_at: nowIso
        })
        .eq('id', profile.id)
        .select()
        .single();

      if (profileUpdateError) {
        logger.error(`[SubscriptionActivation] Profile update error (attempt ${profileUpdateAttempts}):`, profileUpdateError);
        if (profileUpdateAttempts < maxProfileUpdateAttempts) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      } else if (updatedProfile) {
        logger.dev('[SubscriptionActivation] Profile synced:', {
          profile_id: profile.id,
          subscription_plan: updatedProfile.subscription_plan
        });
        profileUpdateSuccess = true;
      }
    }

    if (!profileUpdateSuccess) {
      logger.error('[SubscriptionActivation] CRITICAL: Failed to sync profile!');
    } else {
      setCached(profileCacheKey, profile, PROFILE_CACHE_TTL_MS);
    }

    return NextResponse.json({
      success: true,
      subscription_id: subscriptionId,
      plan_name: plan.name,
      plan_slug: planSlug,
      expires_at: periodEnd,
      message: `Subscription ${plan.name} activated successfully!`,
      profile_synced: profileUpdateSuccess
    });
  } catch (error) {
    logger.error('[SubscriptionActivation] Activation error:', error);
    return NextResponse.json({ success: false, error: 'Failed to activate subscription' }, { status: 500 });
  }
}
