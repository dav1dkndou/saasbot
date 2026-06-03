import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type ProfileRow = {
  id: string;
  subscription_plan: string | null;
};

const profileCache = new Map<string, CacheEntry<ProfileRow | null>>();
const PROFILE_CACHE_TTL_MS = 30_000;

function getCachedProfile(userId: string): ProfileRow | null | undefined {
  const key = `subscription:start-trial:profile:${userId}`;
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
  const key = `subscription:start-trial:profile:${userId}`;
  profileCache.set(key, {
    value: profile,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS
  });
}

async function getProfileByUserId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  userId: string
): Promise<ProfileRow | null> {
  const cached = getCachedProfile(userId);
  if (cached !== undefined) {
    return cached;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, subscription_plan')
    .eq('user_id', userId)
    .single();

  if (error || !profile) {
    setCachedProfile(userId, null);
    return null;
  }

  const typedProfile = profile as ProfileRow;
  setCachedProfile(userId, typedProfile);
  return typedProfile;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const userId = typeof body.userId === 'string' ? body.userId : '';

    if (!userId) {
      return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();
    const profile = await getProfileByUserId(supabase, userId);

    if (!profile) {
      return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 400 });
    }

    if (profile.subscription_plan && profile.subscription_plan !== 'free') {
      return NextResponse.json({ success: false, error: 'User already has active subscription' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        subscription_plan: 'free',
        subscription_status: 'active',
        subscription_expires_at: null,
        updated_at: nowIso
      })
      .eq('user_id', userId);

    if (updateError) {
      throw updateError;
    }

    setCachedProfile(userId, {
      id: profile.id,
      subscription_plan: 'free'
    });

    return NextResponse.json({
      success: true,
      subscription: { plan: 'free', status: 'active' },
      message: 'Free Plan berhasil diaktifkan! Nikmati akses gratis selamanya dengan biaya platform 1% per transaksi.'
    });
  } catch (error) {
    logger.error('Start subscription error:', error);
    return NextResponse.json({ success: false, error: 'Failed to start subscription' }, { status: 500 });
  }
}
