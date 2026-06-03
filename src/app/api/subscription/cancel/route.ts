import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type ProfileRow = {
  id: string;
  user_id: string;
  subscription_plan: string;
  subscription_expires_at: string | null;
};

const profileCache = new Map<string, CacheEntry<ProfileRow | null>>();
const PROFILE_CACHE_TTL_MS = 30_000;

function getCachedProfile(userId: string): ProfileRow | null | undefined {
  const key = `subscription:cancel:profile:${userId}`;
  const entry = profileCache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    profileCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCachedProfile(userId: string, profile: ProfileRow | null): void {
  const key = `subscription:cancel:profile:${userId}`;
  profileCache.set(key, {
    value: profile,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS
  });
}

async function getProfileByAuthUserId(authUserId: string): Promise<ProfileRow | null> {
  const cached = getCachedProfile(authUserId);
  if (cached !== undefined) {
    return cached;
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, user_id, subscription_plan, subscription_expires_at')
    .eq('user_id', authUserId)
    .single();

  if (error || !data) {
    setCachedProfile(authUserId, null);
    return null;
  }

  const profile = data as ProfileRow;
  setCachedProfile(authUserId, profile);
  return profile;
}

function isAuthorizedTarget(requestedUserId: unknown, authUserId: string, profileId: string): boolean {
  if (!requestedUserId || typeof requestedUserId !== 'string') {
    return true;
  }
  return requestedUserId === authUserId || requestedUserId === profileId;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { userId } = await request.json();
    const profile = await getProfileByAuthUserId(user.id);

    if (!profile) {
      return NextResponse.json({ success: false, error: 'Profile not found' }, { status: 404 });
    }

    if (!isAuthorizedTarget(userId, user.id, profile.id)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    if (profile.subscription_plan === 'free') {
      return NextResponse.json({ success: false, error: 'No active subscription to cancel' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        subscription_status: 'cancelled',
        updated_at: nowIso
      })
      .eq('id', profile.id);

    if (updateError) {
      logger.error('Error cancelling subscription:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to cancel subscription' }, { status: 500 });
    }

    const { error: subscriptionUpdateError } = await supabase
      .from('user_subscriptions')
      .update({
        status: 'cancelled',
        cancel_at_period_end: true,
        updated_at: nowIso
      })
      .eq('user_id', profile.id)
      .eq('status', 'active');

    if (subscriptionUpdateError) {
      logger.warn('Warning: Could not update user_subscriptions table:', subscriptionUpdateError);
    }

    const activityLogger = new ActivityLogger(request);
    await activityLogger.log({
      user_id: profile.id,
      action: ActivityTypes.SUBSCRIPTION_CANCEL,
      resource_type: ResourceTypes.SUBSCRIPTION,
      description: `Cancelled ${profile.subscription_plan} subscription`,
      metadata: {
        plan: profile.subscription_plan,
        expires_at: profile.subscription_expires_at,
        cancel_at_period_end: true
      }
    });

    setCachedProfile(user.id, {
      ...profile,
      subscription_plan: profile.subscription_plan,
      subscription_expires_at: profile.subscription_expires_at
    });

    return NextResponse.json({
      success: true,
      message: 'Subscription cancelled successfully. Your plan will remain active until the expiry date.',
      subscription: {
        plan: profile.subscription_plan,
        status: 'cancelled',
        expires_at: profile.subscription_expires_at
      }
    });
  } catch (error) {
    logger.error('Error in subscription cancel API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
