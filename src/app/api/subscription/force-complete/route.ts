import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { normalizePlanSlug } from '@/lib/plan-helpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type TransactionRow = {
  id: string;
  metadata: Record<string, unknown>;
};

type PlanRow = {
  id: string;
  billing_cycle: string;
};

type ProfileRow = {
  id: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const TXN_CACHE_TTL_MS = 30_000;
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

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return value as Record<string, unknown>;
}

function toStringOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function calcEndDateIso(billingCycle: string, now: Date): string {
  if (billingCycle === 'yearly') {
    return new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
  }
  return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
}

async function getRecentTopupTransactions(supabase: ReturnType<typeof createServiceRoleSupabase>) {
  return fromCache<Record<string, unknown>[]>(`subscription:force-complete:recent-topups`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('reference_type', 'top_up')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !data) {
      return [];
    }

    return data.map(tx => ({
      id: tx.id,
      metadata: toRecord(tx.metadata)
    }));
  });
}

async function getTransactionByInvoice(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  invoice: string
): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:force-complete:txn:${invoice}`, TXN_CACHE_TTL_MS, async () => {
    const recentTopups = await getRecentTopupTransactions(supabase);
    const matched = recentTopups.find(txn => {
      const metadata = toRecord(txn.metadata);
      return (
        metadata.sekalipay_invoice === invoice ||
        metadata.tokopay_invoice === invoice ||
        metadata.sakurupiah_trx_id === invoice ||
        JSON.stringify(metadata).includes(invoice)
      );
    });

    if (!matched) {
      return null;
    }

    return {
      id: String(matched.id),
      metadata: toRecord(matched.metadata)
    };
  });
}

async function getProfileByAuthUserId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  authUserId: string
): Promise<ProfileRow | null> {
  return fromCache<ProfileRow | null>(`subscription:force-complete:profile:${authUserId}`, PROFILE_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('profiles').select('id').eq('user_id', authUserId).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as ProfileRow;
  });
}

async function getPlanBySlug(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  planSlug: string
): Promise<PlanRow | null> {
  return fromCache<PlanRow | null>(`subscription:force-complete:plan:${planSlug}`, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('subscription_plans').select('id, billing_cycle').eq('slug', planSlug).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as PlanRow;
  });
}

async function syncProfileWithRetry(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  profileId: string,
  normalizedSlug: string,
  endDateIso: string,
  nowIso: string
): Promise<boolean> {
  let success = false;
  let attempts = 0;
  const maxAttempts = 3;

  while (!success && attempts < maxAttempts) {
    attempts++;

    const { data, error } = await supabase
      .from('profiles')
      .update({
        subscription_plan: normalizedSlug,
        subscription_status: 'active',
        subscription_expires_at: endDateIso,
        updated_at: nowIso
      })
      .eq('id', profileId)
      .select()
      .single();

    if (error) {
      logger.error(`[ForceComplete] Profile update error (attempt ${attempts}):`, error);
      if (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } else if (data) {
      success = true;
    }
  }

  return success;
}

async function activateSubscriptionForTransaction(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: TransactionRow,
  invoice: string,
  reason: string,
  adminNote: string
) {
  const metadata = toRecord(transaction.metadata);
  const planSlug = toStringOrEmpty(metadata.plan_slug);
  const authUserId = toStringOrEmpty(metadata.user_id);

  if (!planSlug || !authUserId) {
    logger.error('[ForceComplete] Missing subscription metadata');
    return NextResponse.json({ success: false, error: 'Invalid subscription transaction' }, { status: 400 });
  }

  const profile = await getProfileByAuthUserId(supabase, authUserId);
  if (!profile) {
    logger.error('[ForceComplete] Profile not found for auth user:', authUserId);
    return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 400 });
  }

  const plan = await getPlanBySlug(supabase, planSlug);
  if (!plan) {
    logger.error('[ForceComplete] Plan not found:', planSlug);
    return NextResponse.json({ success: false, error: 'Plan not found' }, { status: 400 });
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const endDateIso = calcEndDateIso(plan.billing_cycle, now);

  const { data: existingSubscription } = await supabase
    .from('user_subscriptions')
    .select('*')
    .eq('user_id', profile.id)
    .eq('status', 'active')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let subscriptionData: Record<string, unknown> | null = null;

  if (existingSubscription) {
    const { data: updatedSub, error: updateError } = await supabase
      .from('user_subscriptions')
      .update({
        plan_id: plan.id,
        status: 'active',
        current_period_start: nowIso,
        current_period_end: endDateIso,
        next_billing_date: endDateIso,
        payment_gateway_subscription_id: invoice,
        last_payment_attempt: nowIso,
        payment_failure_count: 0,
        is_trial: false,
        converted_from_trial: Boolean(existingSubscription.is_trial),
        updated_at: nowIso
      })
      .eq('id', existingSubscription.id)
      .select()
      .single();

    if (updateError) {
      logger.error('[ForceComplete] Failed to update subscription:', updateError);
      throw updateError;
    }

    subscriptionData = updatedSub as Record<string, unknown>;
  } else {
    const { data: newSub, error: createError } = await supabase
      .from('user_subscriptions')
      .insert({
        user_id: profile.id,
        plan_id: plan.id,
        status: 'active',
        current_period_start: nowIso,
        current_period_end: endDateIso,
        is_trial: false,
        trial_started_at: null,
        trial_ends_at: null,
        converted_from_trial: false,
        next_billing_date: endDateIso,
        payment_gateway_subscription_id: invoice,
        last_payment_attempt: nowIso,
        payment_failure_count: 0,
        auto_renew: true
      })
      .select()
      .single();

    if (createError) {
      logger.error('[ForceComplete] Failed to create subscription:', createError);
      throw createError;
    }

    subscriptionData = newSub as Record<string, unknown>;
  }

  const normalizedSlug = normalizePlanSlug(planSlug);
  const profileSynced = await syncProfileWithRetry(supabase, profile.id, normalizedSlug, endDateIso, nowIso);

  const updatedMetadata = {
    ...metadata,
    payment_status: 'force_completed',
    processed_at: nowIso,
    subscription_activated: true,
    force_completion: true,
    force_reason: reason || 'Manual admin override',
    admin_note: adminNote || 'Force completed by admin',
    force_completed_at: nowIso
  };

  await supabase.from('customer_balance_transactions').update({ metadata: updatedMetadata }).eq('id', transaction.id);

  setCached(
    `subscription:force-complete:txn:${invoice}`,
    {
      id: transaction.id,
      metadata: updatedMetadata
    } as TransactionRow,
    TXN_CACHE_TTL_MS
  );

  return NextResponse.json({
    success: true,
    message: 'Subscription force activated successfully!',
    payment_status: 'force_completed',
    subscription_activated: true,
    plan: planSlug,
    subscription_id: subscriptionData?.id,
    current_period_end: subscriptionData?.current_period_end,
    next_billing_date: subscriptionData?.next_billing_date,
    force_completion: true,
    reason: reason || 'Manual admin override',
    profile_synced: profileSynced
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const invoice = toStringOrEmpty(body.invoice);
    const reason = toStringOrEmpty(body.reason);
    const adminNote = toStringOrEmpty(body.adminNote);

    logger.dev('[ForceComplete] Manual force completion for:', { invoice, reason, adminNote });

    if (!invoice) {
      return NextResponse.json({ success: false, error: 'Invoice is required' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();
    const transaction = await getTransactionByInvoice(supabase, invoice);

    if (!transaction) {
      logger.error('[ForceComplete] Transaction not found for invoice:', invoice);
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    const metadata = toRecord(transaction.metadata);
    if (metadata.is_subscription) {
      try {
        return await activateSubscriptionForTransaction(supabase, transaction, invoice, reason, adminNote);
      } catch (activationError) {
        logger.error('[ForceComplete] Activation error:', activationError);
        return NextResponse.json(
          {
            success: false,
            error: 'Failed to force activate subscription',
            details: activationError instanceof Error ? activationError.message : String(activationError)
          },
          { status: 500 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const updatedMetadata = {
      ...metadata,
      payment_status: 'force_completed',
      processed_at: nowIso,
      force_completion: true,
      force_reason: reason || 'Manual admin override',
      admin_note: adminNote || 'Force completed by admin',
      force_completed_at: nowIso
    };

    await supabase.from('customer_balance_transactions').update({ metadata: updatedMetadata }).eq('id', transaction.id);

    setCached(
      `subscription:force-complete:txn:${invoice}`,
      {
        id: transaction.id,
        metadata: updatedMetadata
      } as TransactionRow,
      TXN_CACHE_TTL_MS
    );

    return NextResponse.json({
      success: true,
      message: 'Transaction force completed successfully!',
      payment_status: 'force_completed',
      transaction_id: transaction.id,
      force_completion: true,
      reason: reason || 'Manual admin override'
    });
  } catch (error) {
    logger.error('[ForceComplete] Force completion error:', error);
    return NextResponse.json({ success: false, error: 'Failed to force complete payment' }, { status: 500 });
  }
}
