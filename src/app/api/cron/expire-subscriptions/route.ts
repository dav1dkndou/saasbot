import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { sendSubscriptionExpiredEmail, sendDowngradeNotificationEmail } from '@/email-templates/subscription-notifications';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonResult = { body: unknown; status: number };

type PlanInfo = {
  name?: string;
  slug?: string;
};

const CACHE_TTL_MS = 30_000;
let lastExecution: { result: JsonResult; expiresAt: number } | null = null;
let inFlightExecution: Promise<JsonResult> | null = null;

function nowMs(): number {
  return Date.now();
}

function json(body: unknown, status = 200): JsonResult {
  return { body, status };
}

function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  return !!cronSecret && authHeader === `Bearer ${cronSecret}`;
}

function parsePlan(input: unknown): PlanInfo {
  if (!input || typeof input !== 'object') {
    return {};
  }

  const plan = input as Record<string, unknown>;
  return {
    name: typeof plan.name === 'string' ? plan.name : undefined,
    slug: typeof plan.slug === 'string' ? plan.slug : undefined
  };
}

async function downgradeToFreePlan(supabase: ReturnType<typeof createServiceRoleSupabase>, profileId: string, now: Date) {
  const { data: profile, error: profileFetchError } = await supabase
    .from('profiles')
    .select('user_id')
    .eq('id', profileId)
    .single();

  if (profileFetchError || !profile) {
    logger.warn(`[Expire Cron] Failed to fetch profile ${profileId} for downgrade:`, profileFetchError);
    return;
  }

  const authUserId = profile.user_id;

  const { error: deactivateError } = await supabase
    .from('bots')
    .update({ status: 'inactive', updated_at: now.toISOString() })
    .eq('user_id', authUserId)
    .eq('status', 'active');

  if (deactivateError) {
    logger.warn(`[Expire Cron] Failed to deactivate bots for user ${authUserId}:`, deactivateError);
  }

  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      subscription_plan: 'free',
      subscription_status: 'active',
      subscription_expires_at: null,
      updated_at: now.toISOString()
    })
    .eq('id', profileId);

  if (profileError) {
    logger.warn(`[Expire Cron] Failed to update profile for user ${profileId}:`, profileError);
  }
}

async function runExpireSubscriptions(): Promise<JsonResult> {
  const supabase = createServiceRoleSupabase();
  const now = new Date();

  logger.dev(`[Expire Cron] Starting subscription expiry check at ${now.toISOString()}`);

  const { data: expiredTrials, error: trialError } = await supabase
    .from('user_subscriptions')
    .select(`
        id,
        user_id,
        trial_ends_at,
        subscription_plans!inner(name, slug)
      `)
    .eq('status', 'active')
    .eq('is_trial', true)
    .lt('trial_ends_at', now.toISOString());

  if (trialError) {
    logger.error('[Expire Cron] Failed to fetch expired trials:', trialError);
  }

  const { data: expiredSubscriptions, error: fetchError } = await supabase
    .from('user_subscriptions')
    .select(`
        id,
        user_id,
        current_period_end,
        subscription_plans!inner(name, slug)
      `)
    .eq('status', 'active')
    .eq('is_trial', false)
    .lt('current_period_end', now.toISOString());

  if (fetchError) {
    logger.error('[Expire Cron] Failed to fetch expired subscriptions:', fetchError);
  }

  let trialExpiredCount = 0;
  let subscriptionExpiredCount = 0;
  let errorCount = 0;
  const results: Array<Record<string, unknown>> = [];

  if (expiredTrials && expiredTrials.length > 0) {
    for (const trial of expiredTrials) {
      try {
        const planName = parsePlan(trial.subscription_plans).name || 'Trial';

        await supabase
          .from('user_subscriptions')
          .update({ status: 'expired', is_trial: false, updated_at: now.toISOString() })
          .eq('id', trial.id);

        await downgradeToFreePlan(supabase, trial.user_id, now);

        const { data: profile } = await supabase
          .from('profiles')
          .select('email, full_name')
          .eq('id', trial.user_id)
          .single();

        if (profile?.email) {
          try {
            await sendSubscriptionExpiredEmail({
              userEmail: profile.email,
              userName: profile.full_name || profile.email,
              planName: `${planName} (Trial)`,
              expiryDate: trial.trial_ends_at!
            });
          } catch (emailError) {
            logger.warn(`[Expire Cron] Failed to send email to ${profile.email}:`, emailError);
          }
        }

        trialExpiredCount++;
        results.push({
          user_id: trial.user_id,
          type: 'trial',
          plan: planName,
          status: 'downgraded_to_free',
          expired_at: trial.trial_ends_at
        });
      } catch (error) {
        errorCount++;
        results.push({ user_id: trial.user_id, type: 'trial', status: 'error', error: (error as Error).message });
      }
    }
  }

  if (expiredSubscriptions && expiredSubscriptions.length > 0) {
    for (const subscription of expiredSubscriptions) {
      try {
        const planName = parsePlan(subscription.subscription_plans).name || 'Unknown';

        await supabase
          .from('user_subscriptions')
          .update({ status: 'expired', updated_at: now.toISOString() })
          .eq('id', subscription.id);

        await downgradeToFreePlan(supabase, subscription.user_id, now);

        const { data: profile } = await supabase
          .from('profiles')
          .select('email, full_name')
          .eq('id', subscription.user_id)
          .single();

        if (profile?.email) {
          try {
            await sendSubscriptionExpiredEmail({
              userEmail: profile.email,
              userName: profile.full_name || profile.email,
              planName,
              expiryDate: subscription.current_period_end
            });
            await sendDowngradeNotificationEmail({
              userEmail: profile.email,
              userName: profile.full_name || profile.email,
              planName: 'Free',
              expiryDate: subscription.current_period_end,
              previousPlan: planName
            });
          } catch (emailError) {
            logger.warn(`[Expire Cron] Failed to send email to ${profile.email}:`, emailError);
          }
        }

        subscriptionExpiredCount++;
        results.push({
          user_id: subscription.user_id,
          type: 'subscription',
          plan: planName,
          status: 'downgraded_to_free',
          expired_at: subscription.current_period_end
        });
      } catch (error) {
        errorCount++;
        results.push({ user_id: subscription.user_id, type: 'subscription', status: 'error', error: (error as Error).message });
      }
    }
  }

  const totalExpired = trialExpiredCount + subscriptionExpiredCount;

  if (totalExpired === 0) {
    return json({ success: true, message: 'No subscriptions to expire', expired_count: 0 });
  }

  return json({
    success: true,
    message: `Expired ${totalExpired} subscriptions (${trialExpiredCount} trials, ${subscriptionExpiredCount} paid), ${errorCount} errors`,
    trial_expired_count: trialExpiredCount,
    subscription_expired_count: subscriptionExpiredCount,
    error_count: errorCount,
    results
  });
}

async function executeWithCache(): Promise<JsonResult> {
  const cached = lastExecution;
  const ts = nowMs();
  if (cached && cached.expiresAt > ts) {
    return cached.result;
  }

  if (inFlightExecution) {
    return inFlightExecution;
  }

  inFlightExecution = runExpireSubscriptions()
    .then((result) => {
      lastExecution = { result, expiresAt: nowMs() + CACHE_TTL_MS };
      return result;
    })
    .finally(() => {
      inFlightExecution = null;
    });

  return inFlightExecution;
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const result = await executeWithCache();
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    logger.error('[Expire Cron] Fatal error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error', details: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
