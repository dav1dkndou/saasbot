import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { sendExpiryReminderEmail } from '@/email-templates/subscription-notifications';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonResult = { body: unknown; status: number };

type PlanInfo = {
  name?: string;
  slug?: string;
  price?: number;
  billing_cycle?: string;
};

type AutoRenewSettings = {
  enabled?: boolean;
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
    slug: typeof plan.slug === 'string' ? plan.slug : undefined,
    price: typeof plan.price === 'number' ? plan.price : undefined,
    billing_cycle: typeof plan.billing_cycle === 'string' ? plan.billing_cycle : undefined
  };
}

function parseAutoRenewSettings(input: unknown): AutoRenewSettings {
  if (!input || typeof input !== 'object') {
    return {};
  }

  const settings = input as Record<string, unknown>;
  return {
    enabled: typeof settings.enabled === 'boolean' ? settings.enabled : undefined
  };
}

async function runAutoRenewal(): Promise<JsonResult> {
  const supabase = createServiceRoleSupabase();
  const now = new Date();
  const threeDaysFromNow = new Date(now);
  threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

  logger.dev(`[AutoRenewal] Starting auto-renewal check at ${now.toISOString()}`);

  const { data: expiringSubscriptions, error: fetchError } = await supabase
    .from('user_subscriptions')
    .select(`
        id,
        user_id,
        plan_id,
        current_period_end,
        auto_renew,
        subscription_plans!inner(
          name,
          slug,
          price,
          billing_cycle
        )
      `)
    .eq('status', 'active')
    .eq('auto_renew', true)
    .lt('current_period_end', threeDaysFromNow.toISOString())
    .gt('current_period_end', now.toISOString());

  if (fetchError) {
    logger.error('[AutoRenewal] Failed to fetch expiring subscriptions:', fetchError);
    return json({ success: false, error: 'Failed to fetch subscriptions' }, 500);
  }

  if (!expiringSubscriptions || expiringSubscriptions.length === 0) {
    logger.dev('[AutoRenewal] No subscriptions to renew');
    return json({ success: true, message: 'No subscriptions to renew', renewed_count: 0 });
  }

  let successCount = 0;
  let failedCount = 0;
  let insufficientBalance = 0;
  const results: Array<Record<string, unknown>> = [];

  for (const subscription of expiringSubscriptions) {
    try {
      const plan = parsePlan(subscription.subscription_plans);
      const planName = plan.name || 'Unknown';
      const planSlug = plan.slug || 'unknown';
      const planPrice = plan.price || 0;

      if (planPrice === 0) {
        continue;
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id, balance, email, full_name, auto_renewal_settings')
        .eq('id', subscription.user_id)
        .single();

      if (profileError || !profile) {
        failedCount++;
        continue;
      }

      const autoRenewalSettings = parseAutoRenewSettings(profile.auto_renewal_settings);
      if (autoRenewalSettings.enabled === false) {
        continue;
      }

      if (profile.balance < planPrice) {
        insufficientBalance++;

        if (profile.email) {
          try {
            await sendExpiryReminderEmail({
              userEmail: profile.email,
              userName: profile.full_name || profile.email,
              planName,
              expiryDate: subscription.current_period_end
            });
          } catch (emailErr) {
            logger.warn(`[AutoRenewal] Failed to send reminder to ${profile.email}:`, emailErr);
          }
        }

        results.push({
          user_id: subscription.user_id,
          status: 'insufficient_balance',
          balance: profile.balance,
          required: planPrice
        });
        continue;
      }

      const newBalance = profile.balance - planPrice;
      const balanceBefore = profile.balance;

      const { error: balanceError } = await supabase
        .from('profiles')
        .update({ balance: newBalance, updated_at: now.toISOString() })
        .eq('id', profile.id);

      if (balanceError) {
        failedCount++;
        continue;
      }

      const { error: transactionError } = await supabase.from('customer_balance_transactions').insert({
        user_id: profile.id,
        type: 'debit',
        amount: planPrice,
        balance_before: balanceBefore,
        balance_after: newBalance,
        description: `Auto-renewal: ${planName}`,
        reference_type: 'subscription',
        reference_id: subscription.id,
        metadata: { auto_renewal: true, plan_slug: planSlug }
      });

      if (transactionError) {
        logger.error(`[AutoRenewal] Failed to record transaction for user ${subscription.user_id}:`, transactionError);
      }

      const nextPeriodStart = new Date(subscription.current_period_end);
      const nextPeriodEnd = new Date(nextPeriodStart);
      if (plan.billing_cycle === 'yearly') {
        nextPeriodEnd.setFullYear(nextPeriodEnd.getFullYear() + 1);
      } else {
        nextPeriodEnd.setMonth(nextPeriodEnd.getMonth() + 1);
      }

      const { error: renewError } = await supabase
        .from('user_subscriptions')
        .update({
          current_period_start: nextPeriodStart.toISOString(),
          current_period_end: nextPeriodEnd.toISOString(),
          next_billing_date: nextPeriodEnd.toISOString(),
          updated_at: now.toISOString()
        })
        .eq('id', subscription.id);

      if (renewError) {
        await supabase.from('profiles').update({ balance: balanceBefore }).eq('id', profile.id);

        await supabase
          .from('customer_balance_transactions')
          .update({
            metadata: {
              auto_renewal: true,
              plan_slug: planSlug,
              reversed: true,
              reversed_at: now.toISOString(),
              reversed_reason: 'subscription_renewal_failed'
            }
          })
          .eq('reference_type', 'subscription')
          .eq('reference_id', subscription.id)
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(1);

        failedCount++;
        results.push({
          user_id: subscription.user_id,
          status: 'renewal_failed_rolled_back',
          error: renewError.message
        });
        continue;
      }

      const { error: profileSyncError } = await supabase
        .from('profiles')
        .update({
          subscription_expires_at: nextPeriodEnd.toISOString(),
          subscription_status: 'active',
          updated_at: now.toISOString()
        })
        .eq('id', profile.id);

      if (profileSyncError) {
        logger.warn(`[AutoRenewal] Failed to sync profile expiry for user ${subscription.user_id}:`, profileSyncError);
      }

      successCount++;
      results.push({
        user_id: subscription.user_id,
        status: 'renewed',
        plan: planName,
        amount: planPrice,
        new_period_end: nextPeriodEnd.toISOString()
      });
    } catch (error) {
      failedCount++;
      logger.error(`[AutoRenewal] Error processing subscription ${subscription.id}:`, error);
      results.push({ user_id: subscription.user_id, status: 'error', error: (error as Error).message });
    }
  }

  return json({
    success: true,
    message: `Auto-renewed ${successCount} subscriptions`,
    renewed_count: successCount,
    insufficient_balance_count: insufficientBalance,
    failed_count: failedCount,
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

  inFlightExecution = runAutoRenewal()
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
    logger.error('[AutoRenewal] Fatal error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error', details: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
