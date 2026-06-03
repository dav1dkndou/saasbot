import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { normalizePlanSlug } from '@/lib/plan-helpers';
import { getProfileId } from '@/lib/subscription';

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
  name: string;
  slug: string;
  billing_cycle: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const TXN_CACHE_TTL_MS = 30_000;
const STATUS_CACHE_TTL_MS = 15_000;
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

function toStringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function getPeriodEndIso(billingCycle: string, now: Date): string {
  if (billingCycle === 'yearly') {
    return new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
  }
  return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
}

async function getTransactionById(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transactionId: string
): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:sekalipay:txn:id:${transactionId}`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('customer_balance_transactions').select('*').eq('id', transactionId).maybeSingle();
    if (error || !data) {
      return null;
    }
    return {
      id: data.id,
      metadata: toRecord(data.metadata)
    };
  });
}

async function getTransactionByInvoice(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  invoice: string
): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:sekalipay:txn:invoice:${invoice}`, TXN_CACHE_TTL_MS, async () => {
    const { data: transactions, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .or(`metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${invoice}`)
      .order('created_at', { ascending: false })
      .limit(1);

    if (error || !transactions || transactions.length === 0) {
      return null;
    }

    return {
      id: transactions[0].id,
      metadata: toRecord(transactions[0].metadata)
    };
  });
}

async function getProfileIdCached(authUserId: string): Promise<string> {
  return fromCache<string>(`subscription:sekalipay:profile-id:${authUserId}`, PROFILE_CACHE_TTL_MS, async () => getProfileId(authUserId));
}

async function getPlanBySlug(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  planSlug: string
): Promise<PlanRow | null> {
  return fromCache<PlanRow | null>(`subscription:sekalipay:plan:${planSlug}`, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('subscription_plans')
      .select('id, name, slug, billing_cycle')
      .eq('slug', planSlug)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return data as PlanRow;
  });
}

async function getGatewayStatusCached(sekalipayRefId: string) {
  return fromCache(
    `subscription:sekalipay:status:${sekalipayRefId}`,
    STATUS_CACHE_TTL_MS,
    async () => getSekalipayPaymentStatus(sekalipayRefId)
  );
}

async function syncProfileSubscription(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  authUserId: string,
  normalizedSlug: string,
  endDateIso: string,
  nowIso: string
): Promise<boolean> {
  let profileUpdateSuccess = false;
  let profileUpdateAttempts = 0;
  const maxProfileUpdateAttempts = 3;

  while (!profileUpdateSuccess && profileUpdateAttempts < maxProfileUpdateAttempts) {
    profileUpdateAttempts++;

    const { data: updatedProfile, error: profileUpdateError } = await supabase
      .from('profiles')
      .update({
        subscription_plan: normalizedSlug,
        subscription_status: 'active',
        subscription_expires_at: endDateIso,
        updated_at: nowIso
      })
      .eq('user_id', authUserId)
      .select()
      .single();

    if (profileUpdateError) {
      logger.error(`[CheckPayment-Sekalipay] Profile update error (attempt ${profileUpdateAttempts}):`, profileUpdateError);
      if (profileUpdateAttempts < maxProfileUpdateAttempts) {
        await new Promise(resolve => setTimeout(resolve, profileUpdateAttempts * 500));
      }
    } else if (updatedProfile) {
      profileUpdateSuccess = true;
    }
  }

  return profileUpdateSuccess;
}

export async function POST(request: NextRequest) {
  try {
    const { invoice, userId, transactionId } = await request.json();

    logger.dev('[CheckPayment-Sekalipay] Checking Sekalipay payment status:', {
      invoice,
      userId,
      transactionId
    });

    if (!invoice && !transactionId) {
      return NextResponse.json({ success: false, error: 'Missing invoice or transaction ID' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const transaction = transactionId
      ? await getTransactionById(supabase, String(transactionId))
      : await getTransactionByInvoice(supabase, String(invoice));

    if (!transaction) {
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    const metadata = toRecord(transaction.metadata);
    const sekalipayRefId = toStringValue(metadata.sekalipay_ref_id) || toStringValue(metadata.sekalipay_invoice);

    if (!sekalipayRefId) {
      return NextResponse.json({ success: false, error: 'No Sekalipay reference found in transaction' }, { status: 400 });
    }

    logger.dev('[CheckPayment-Sekalipay] Found transaction:', {
      id: transaction.id,
      ref_id: sekalipayRefId,
      current_status: metadata.payment_status
    });

    if (metadata.payment_status === 'completed' || metadata.payment_status === 'paid') {
      return NextResponse.json({
        success: true,
        payment_status: 'completed',
        subscription_activated: true,
        already_processed: true,
        message: 'Payment already completed'
      });
    }

    const statusResult = await getGatewayStatusCached(sekalipayRefId);

    if (!statusResult.status) {
      logger.error('[CheckPayment-Sekalipay] Sekalipay API error:', statusResult.message);
      return NextResponse.json(
        {
          error: 'Failed to check payment status',
          details: statusResult.message
        },
        { status: 503 }
      );
    }

    const statusData = toRecord(statusResult.data);
    const paymentStatus = toStringValue(statusData.status).toLowerCase() || 'unknown';
    const isCompleted = ['paid', 'completed', 'success'].includes(paymentStatus);

    if (!isCompleted) {
      return NextResponse.json({
        success: true,
        payment_status: 'pending',
        subscription_activated: false,
        message: 'Payment is still pending'
      });
    }

    const planSlug = toStringValue(metadata.plan_slug);
    const authUserId = toStringValue(metadata.user_id);

    if (!planSlug || !authUserId) {
      logger.error('[CheckPayment-Sekalipay] Missing plan info in transaction metadata');
      return NextResponse.json({ success: false, error: 'Invalid transaction metadata' }, { status: 400 });
    }

    const profileId = await getProfileIdCached(authUserId);
    const plan = await getPlanBySlug(supabase, planSlug);

    if (!plan) {
      logger.error('[CheckPayment-Sekalipay] Plan not found:', planSlug);
      return NextResponse.json({ success: false, error: 'Plan not found' }, { status: 404 });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const endDateIso = getPeriodEndIso(plan.billing_cycle, now);

    const transactionMetadata = {
      ...metadata,
      payment_status: 'completed',
      completed_at: nowIso,
      sekalipay_status: paymentStatus
    };

    await supabase
      .from('customer_balance_transactions')
      .update({ metadata: transactionMetadata })
      .eq('id', transaction.id);

    const cachedTxn: TransactionRow = {
      id: transaction.id,
      metadata: transactionMetadata
    };

    setCached(`subscription:sekalipay:txn:id:${transaction.id}`, cachedTxn, TXN_CACHE_TTL_MS);
    setCached(`subscription:sekalipay:txn:invoice:${sekalipayRefId}`, cachedTxn, TXN_CACHE_TTL_MS);

    const { data: existingSubscription } = await supabase
      .from('user_subscriptions')
      .select('*')
      .eq('user_id', profileId)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingSubscription) {
      await supabase
        .from('user_subscriptions')
        .update({
          plan_id: plan.id,
          status: 'active',
          current_period_start: nowIso,
          current_period_end: endDateIso,
          next_billing_date: endDateIso,
          is_trial: false,
          updated_at: nowIso
        })
        .eq('id', existingSubscription.id);
    } else {
      await supabase
        .from('user_subscriptions')
        .insert({
          user_id: profileId,
          plan_id: plan.id,
          status: 'active',
          current_period_start: nowIso,
          current_period_end: endDateIso,
          next_billing_date: endDateIso,
          is_trial: false,
          auto_renew: true
        });
    }

    const normalizedSlug = normalizePlanSlug(planSlug);
    const profileSynced = await syncProfileSubscription(supabase, authUserId, normalizedSlug, endDateIso, nowIso);

    if (!profileSynced) {
      logger.error('[CheckPayment-Sekalipay] CRITICAL: Failed to sync profile after retries');
    }

    return NextResponse.json({
      success: true,
      payment_status: 'completed',
      subscription_activated: true,
      plan: plan.name,
      plan_name: plan.name,
      end_date: endDateIso,
      profile_synced: profileSynced,
      message: 'Payment successful! Subscription activated.'
    });
  } catch (error) {
    logger.error('[CheckPayment-Sekalipay] Error:', error);
    return NextResponse.json(
      {
        error: 'Failed to check payment status',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
