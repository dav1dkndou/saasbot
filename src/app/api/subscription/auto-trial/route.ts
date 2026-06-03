import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerSupabase } from '@/lib/supabase';
import { checkAndActivateTrial, getTrialStatus } from '@/lib/auto-trial';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type TrialStatus = Awaited<ReturnType<typeof getTrialStatus>>;

const trialStatusCache = new Map<string, CacheEntry<unknown>>();
const TRIAL_STATUS_CACHE_TTL_MS = 20_000;

function getCached<T>(key: string): T | null {
  const entry = trialStatusCache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    trialStatusCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  trialStatusCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function deleteCached(key: string): void {
  trialStatusCache.delete(key);
}

async function getAuthenticatedUserId() {
  const supabase = await createRouteHandlerSupabase();
  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  return user.id;
}

async function getCachedTrialStatus(userId: string) {
  const cacheKey = `auto-trial:status:${userId}`;
  const cached = getCached<TrialStatus>(cacheKey);
  if (cached !== null) {
    return cached;
  }

  const trialStatus = (await getTrialStatus(userId)) as TrialStatus;
  setCached(cacheKey, trialStatus, TRIAL_STATUS_CACHE_TTL_MS);
  return trialStatus;
}

export async function POST(_request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    logger.dev(`[AutoTrialAPI] Processing auto trial for user: ${userId}`);

    const success = await checkAndActivateTrial(userId);

    if (!success) {
      return NextResponse.json({ success: false, error: 'Failed to activate trial' }, { status: 500 });
    }

    deleteCached(`auto-trial:status:${userId}`);
    const trialStatus = await getCachedTrialStatus(userId);

    return NextResponse.json({
      success: true,
      message: trialStatus.hasActiveTrial
        ? 'Trial activated successfully!'
        : 'User already has active subscription',
      trialStatus
    });
  } catch (error) {
    logger.error('[AutoTrialAPI] Error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(_request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const trialStatus = await getCachedTrialStatus(userId);

    return NextResponse.json({
      success: true,
      trialStatus
    });
  } catch (error) {
    logger.error('[AutoTrialAPI] Error getting trial status:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
