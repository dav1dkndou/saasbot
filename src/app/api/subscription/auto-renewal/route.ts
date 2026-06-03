import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';
import { canEnableAutoRenew } from '@/lib/plan-enforcement';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type AutoRenewalSettings = {
  enabled: boolean;
  payment_method: 'balance';
};

type ProfileRow = {
  id: string;
  balance: number | null;
  auto_renewal_settings?: AutoRenewalSettings | null;
};

const PLAN_PRICE = 50_000;
const PROFILE_CACHE_TTL_MS = 30_000;
const REVENUE_CACHE_TTL_MS = 20_000;
const cacheStore = new Map<string, CacheEntry<unknown>>();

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

async function getProfileByUserId(userId: string): Promise<ProfileRow | null> {
  const profileCacheKey = `auto-renew:profile:${userId}`;
  return fromCache<ProfileRow | null>(profileCacheKey, PROFILE_CACHE_TTL_MS, async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.from('profiles').select('id, balance, auto_renewal_settings').eq('user_id', userId).single();
    if (error || !data) {
      return null;
    }
    return data as ProfileRow;
  });
}

async function getAvailableRevenueByStats(request: NextRequest, userId: string): Promise<number | null> {
  const statsCacheKey = `auto-renew:revenue:stats:${userId}`;
  return fromCache<number | null>(statsCacheKey, REVENUE_CACHE_TTL_MS, async () => {
    const statsResponse = await fetch(getInternalApiUrl('/api/withdrawals?action=stats'), {
      headers: {
        Cookie: request.headers.get('cookie') || ''
      }
    });

    if (!statsResponse.ok) {
      return null;
    }

    const statsData = await statsResponse.json();
    logger.dev('[Auto-Renewal] Revenue stats from API:', statsData);
    return Number(statsData.availableRevenue || 0);
  });
}

async function getAvailableRevenueFallback(userId: string, profileId: string): Promise<number> {
  const fallbackCacheKey = `auto-renew:revenue:fallback:${userId}`;
  return fromCache<number>(fallbackCacheKey, REVENUE_CACHE_TTL_MS, async () => {
    const supabase = await createServerSupabase();
    const { data: storesData } = await supabase.from('stores').select('id').eq('user_id', userId);
    const storeIds = (storesData || []).map(store => store.id);

    if (storeIds.length === 0) {
      return 0;
    }

    const { data: ordersData } = await supabase.from('orders').select('total_amount').eq('payment_status', 'paid').in('store_id', storeIds);
    const totalRevenue = (ordersData || []).reduce((sum, order) => sum + Number(order.total_amount), 0);

    const { data: withdrawalsData } = await supabase.from('withdrawals').select('amount').eq('user_id', profileId).eq('status', 'completed');
    const totalWithdrawn = (withdrawalsData || []).reduce((sum, w) => sum + Number(w.amount), 0);

    return Math.max(totalRevenue - totalWithdrawn, 0);
  });
}

async function validateBalanceForAutoRenew(request: NextRequest, userId: string, profileId: string) {
  const availableRevenueFromStats = await getAvailableRevenueByStats(request, userId);
  const availableRevenue = availableRevenueFromStats ?? (await getAvailableRevenueFallback(userId, profileId));

  logger.dev('[Auto-Renewal] Balance check:', {
    availableRevenue,
    planPrice: PLAN_PRICE,
    sufficient: availableRevenue >= PLAN_PRICE
  });

  if (availableRevenue < PLAN_PRICE) {
    return NextResponse.json(
      {
        error: 'Insufficient revenue balance for auto-renewal',
        required_balance: PLAN_PRICE,
        current_balance: availableRevenue,
        message: `Available revenue: ${availableRevenue}, Required: ${PLAN_PRICE}`
      },
      { status: 400 }
    );
  }

  return null;
}

export async function GET(_request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const profile = await getProfileByUserId(user.id);
    if (!profile) {
      logger.error('[Auto-Renewal] Error fetching profile for GET:', user.id);
      return NextResponse.json({ success: false, error: 'Failed to fetch profile' }, { status: 500 });
    }

    const defaultSettings: AutoRenewalSettings = {
      enabled: false,
      payment_method: 'balance'
    };

    const autoRenewalSettings = profile?.auto_renewal_settings || defaultSettings;

    return NextResponse.json({
      success: true,
      settings: autoRenewalSettings
    });
  } catch (error) {
    logger.error('Error in auto-renewal settings GET API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    // Get authenticated user
    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { enabled, payment_method } = body;
    const resolvedPaymentMethod: AutoRenewalSettings['payment_method'] = 'balance';

    if (typeof enabled !== 'boolean') {
      return NextResponse.json({ success: false, error: 'enabled must be a boolean' }, { status: 400 });
    }

    if (payment_method && payment_method !== 'balance') {
      return NextResponse.json({ success: false, error: 'Only balance payment method is supported' }, { status: 400 });
    }

    const profile = await getProfileByUserId(user.id);
    if (!profile) {
      return NextResponse.json({ success: false, error: 'Profile not found' }, { status: 404 });
    }

    if (enabled) {
      const serviceSupabase = createServiceRoleSupabase();
      const autoRenewCheck = await canEnableAutoRenew(serviceSupabase, user.id);
      if (!autoRenewCheck.allowed) {
        return NextResponse.json(
          { success: false, error: autoRenewCheck.error || 'Auto-renewal not available for your plan' },
          { status: 400 }
        );
      }
    }

    if (enabled) {
      logger.dev('[Auto-Renewal] Validating balance for user:', user.id, 'profile:', profile.id);
      try {
        const balanceValidationResponse = await validateBalanceForAutoRenew(request, user.id, profile.id);
        if (balanceValidationResponse) {
          logger.dev('[Auto-Renewal] Insufficient balance');
          return balanceValidationResponse;
        }
        logger.dev('[Auto-Renewal] Balance sufficient');
      } catch (error) {
        logger.error('Error validating revenue balance:', error);
        return NextResponse.json(
          {
            error: 'Failed to validate revenue balance',
            details: (error as Error).message
          },
          { status: 500 }
        );
      }
    }

    const autoRenewalSettings: AutoRenewalSettings = {
      enabled,
      payment_method: resolvedPaymentMethod
    };

    const { data: updatedProfile, error: updateError } = await supabase
      .from('profiles')
      .update({
        auto_renewal_settings: autoRenewalSettings,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', user.id)
      .select()
      .single();

    if (updateError) {
      logger.error('Error updating auto-renewal settings:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to update auto-renewal settings' }, { status: 500 });
    }

    const serviceSupabase = createServiceRoleSupabase();
    const { error: subUpdateError } = await serviceSupabase
      .from('user_subscriptions')
      .update({ auto_renew: enabled, updated_at: new Date().toISOString() })
      .eq('user_id', updatedProfile.id)
      .eq('status', 'active');

    if (subUpdateError) {
      logger.error('Error syncing auto_renew to user_subscriptions:', subUpdateError);
    }

    const activityLogger = new ActivityLogger(request);
    await activityLogger.log({
      user_id: updatedProfile.id,
      action: ActivityTypes.PROFILE_UPDATE,
      resource_type: ResourceTypes.SUBSCRIPTION,
      description: `${enabled ? 'Enabled' : 'Disabled'} auto-renewal with ${resolvedPaymentMethod} payment method`,
      metadata: {
        auto_renewal_settings: autoRenewalSettings,
        previous_balance: profile.balance
      }
    });

    setCached(
      `auto-renew:profile:${user.id}`,
      {
        ...profile,
        auto_renewal_settings: autoRenewalSettings
      } as ProfileRow,
      PROFILE_CACHE_TTL_MS
    );
    deleteCached(`auto-renew:revenue:stats:${user.id}`);
    deleteCached(`auto-renew:revenue:fallback:${user.id}`);

    return NextResponse.json({
      success: true,
      settings: autoRenewalSettings,
      message: `Auto-renewal ${enabled ? 'enabled' : 'disabled'} successfully`
    });
  } catch (error) {
    logger.error('Error in auto-renewal settings PUT API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
