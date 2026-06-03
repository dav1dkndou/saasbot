import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getProfileId } from '@/lib/subscription';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type SubscriptionWithPlan = {
  id: string;
  trial_active: boolean;
  trial_end_date: string | null;
  end_date: string | null;
  is_trial: boolean;
  subscription_plans?: {
    name?: string;
    slug?: string;
    limits?: unknown;
  } | null;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const PROFILE_ID_TTL_MS = 60_000;
const SUBSCRIPTION_TTL_MS = 20_000;
const ACTIVE_BOT_COUNT_TTL_MS = 10_000;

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

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return value as Record<string, unknown>;
}

function toDate(value: unknown): Date | null {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getBotLimit(limits: unknown): number {
  const record = toRecord(limits);
  const bots = record.bots;
  if (typeof bots === 'number' && Number.isFinite(bots)) {
    return Math.max(0, Math.trunc(bots));
  }
  if (typeof bots === 'string' && bots.trim()) {
    const parsed = Number.parseInt(bots, 10);
    if (!Number.isNaN(parsed)) {
      return Math.max(0, parsed);
    }
  }
  return 1;
}

async function getProfileIdCached(userId: string): Promise<string> {
  return fromCache<string>(`subscription:trial-expiry:profile-id:${userId}`, PROFILE_ID_TTL_MS, async () => getProfileId(userId));
}

async function getActiveSubscriptionCached(profileId: string): Promise<SubscriptionWithPlan | null> {
  return fromCache<SubscriptionWithPlan | null>(`subscription:trial-expiry:active-sub:${profileId}`, SUBSCRIPTION_TTL_MS, async () => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('user_subscriptions')
      .select(
        `
        *,
        subscription_plans (*)
      `
      )
      .eq('user_id', profileId)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(1);

    if (error || !data || data.length === 0) {
      return null;
    }

    return data[0] as SubscriptionWithPlan;
  });
}

async function getActiveBotCountCached(userId: string): Promise<number> {
  return fromCache<number>(`subscription:trial-expiry:active-bots:${userId}`, ACTIVE_BOT_COUNT_TTL_MS, async () => {
    const supabase = createServiceRoleSupabase();
    const { count } = await supabase
      .from('bots')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'active');

    return count || 0;
  });
}

async function deactivateUserBots(userId: string, reason: string) {
  const supabase = createServiceRoleSupabase();

  try {
    const { data: bots, error: botsError } = await supabase
      .from('bots')
      .select('id, name, telegram_token')
      .eq('user_id', userId)
      .eq('status', 'active');

    if (botsError) {
      logger.error('Error fetching user bots:', botsError);
      return;
    }

    if (!bots || bots.length === 0) {
      logger.dev(`No active bots found for user ${userId}`);
      return;
    }

    const { error: updateError } = await supabase
      .from('bots')
      .update({
        status: 'suspended',
        updated_at: new Date().toISOString()
      })
      .eq('user_id', userId)
      .eq('status', 'active');

    if (updateError) {
      logger.error('Error deactivating bots:', updateError);
      return;
    }

    deleteCached(`subscription:trial-expiry:active-bots:${userId}`);
    logger.dev(`Deactivated ${bots.length} bots for user ${userId}. Reason: ${reason}`);

    for (const bot of bots) {
      const token = typeof bot.telegram_token === 'string' ? bot.telegram_token : '';
      if (!token) {
        continue;
      }
      try {
        await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`);
      } catch (webhookError) {
        logger.warn(`Failed to remove webhook for bot ${bot.name}:`, webhookError);
      }
    }
  } catch (error) {
    logger.error('Error in deactivateUserBots:', error);
  }
}

async function handleCheckTrialExpiry(userId: string) {
  const supabase = createServiceRoleSupabase();

  let profileId: string;
  try {
    profileId = await getProfileIdCached(userId);
  } catch (profileError) {
    logger.error('[CheckTrialExpiry] Failed to get profile ID:', profileError);
    return NextResponse.json({
      expired: true,
      reason: 'User profile not found',
      action: 'bots_deactivated'
    });
  }

  const subscription = await getActiveSubscriptionCached(profileId);

  if (!subscription) {
    return NextResponse.json({
      expired: true,
      reason: 'Anda saat ini di Free Plan. Upgrade ke Basic atau Pro untuk mengaktifkan bot.',
      action: 'upgrade_required'
    });
  }

  const botLimit = getBotLimit(subscription.subscription_plans?.limits);
  const currentActiveBots = await getActiveBotCountCached(userId);

  if (currentActiveBots >= botLimit) {
    return NextResponse.json({
      expired: true,
      reason: `Limit bot tercapai (${currentActiveBots}/${botLimit}). Nonaktifkan bot lain terlebih dahulu.`,
      action: 'deactivate_other',
      current_active_bots: currentActiveBots,
      bot_limit: botLimit
    });
  }

  const now = new Date();
  const trialEnd = toDate(subscription.trial_end_date);
  const subscriptionEnd = toDate(subscription.end_date);

  const isTrialExpired = Boolean(subscription.trial_active && trialEnd && now > trialEnd);
  if (isTrialExpired) {
    await supabase.from('user_subscriptions').update({ trial_active: false }).eq('id', subscription.id);
    deleteCached(`subscription:trial-expiry:active-sub:${profileId}`);
    await deactivateUserBots(userId, 'Trial expired');

    return NextResponse.json({
      expired: true,
      reason: 'Trial expired',
      trial_end_date: subscription.trial_end_date,
      action: 'bots_deactivated'
    });
  }

  const isSubscriptionExpired = Boolean(!subscription.trial_active && subscriptionEnd && now > subscriptionEnd);
  if (isSubscriptionExpired) {
    await supabase.from('user_subscriptions').update({ status: 'expired' }).eq('id', subscription.id);
    deleteCached(`subscription:trial-expiry:active-sub:${profileId}`);
    await deactivateUserBots(userId, 'Subscription expired');

    return NextResponse.json({
      expired: true,
      reason: 'Subscription expired',
      end_date: subscription.end_date,
      action: 'bots_deactivated'
    });
  }

  const baseDate = subscription.trial_active ? trialEnd : subscriptionEnd;
  const daysUntilExpiry = baseDate
    ? Math.ceil((baseDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : 0;

  return NextResponse.json({
    expired: false,
    trial_active: subscription.trial_active,
    days_until_expiry: daysUntilExpiry,
    plan_name: subscription.subscription_plans?.name,
    action: 'none'
  });
}

export async function POST(request: NextRequest) {
  try {
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID required' }, { status: 400 });
    }

    return await handleCheckTrialExpiry(String(userId));
  } catch (error) {
    logger.error('Error checking trial expiry:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID required' }, { status: 400 });
    }

    return await handleCheckTrialExpiry(userId);
  } catch (error) {
    logger.error('Error in GET trial expiry check:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
