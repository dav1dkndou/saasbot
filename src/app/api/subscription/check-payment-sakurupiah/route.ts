import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { normalizePlanSlug } from '@/lib/plan-helpers';
import { isPaymentCompleted } from '@/lib/constants';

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

type ProfileRow = {
  id: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const TXN_CACHE_TTL_MS = 30_000;
const PLAN_CACHE_TTL_MS = 300_000;
const PROFILE_CACHE_TTL_MS = 60_000;
const STATUS_CACHE_TTL_MS = 15_000;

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

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return value as Record<string, unknown>;
}

const extractStatus = (payload: Record<string, unknown>): string => {
  const nested = payload.data;
  const rootStatus = typeof payload.status === 'string' ? payload.status : undefined;

  if (Array.isArray(nested)) {
    const first = nested[0];
    if (first && typeof first === 'object') {
      const firstStatus = (first as Record<string, unknown>).status;
      if (typeof firstStatus === 'string' && firstStatus) {
        return firstStatus;
      }
    }

    return rootStatus || 'pending';
  }

  if (nested && typeof nested === 'object') {
    const nestedStatus = (nested as Record<string, unknown>).status;
    if (typeof nestedStatus === 'string' && nestedStatus) {
      return nestedStatus;
    }
  }

  return rootStatus || 'pending';
};

async function getTransactionById(supabase: ReturnType<typeof createServiceRoleSupabase>, transactionId: string): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:sakurupiah:txn:id:${transactionId}`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('customer_balance_transactions').select('*').eq('id', transactionId).maybeSingle();
    if (error || !data) {
      return null;
    }
    return {
      id: data.id,
      metadata: asObject(data.metadata)
    };
  });
}

async function getTransactionByInvoice(supabase: ReturnType<typeof createServiceRoleSupabase>, invoice: string): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:sakurupiah:txn:invoice:${invoice}`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('metadata->>sakurupiah_trx_id', invoice)
      .maybeSingle();
    if (error || !data) {
      return null;
    }
    return {
      id: data.id,
      metadata: asObject(data.metadata)
    };
  });
}

async function getProfileByAuthUserId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  authUserId: string
): Promise<ProfileRow | null> {
  return fromCache<ProfileRow | null>(`subscription:sakurupiah:profile:${authUserId}`, PROFILE_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('profiles').select('id').eq('user_id', authUserId).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as ProfileRow;
  });
}

async function getPlanBySlug(supabase: ReturnType<typeof createServiceRoleSupabase>, planSlug: string): Promise<PlanRow | null> {
  return fromCache<PlanRow | null>(`subscription:sakurupiah:plan:${planSlug}`, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('subscription_plans').select('id, name, slug, billing_cycle').eq('slug', planSlug).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as PlanRow;
  });
}

async function getSakurupiahPaymentStatusCached(invoice: string) {
  return fromCache(`subscription:sakurupiah:status:${invoice}`, STATUS_CACHE_TTL_MS, async () => getSakurupiahStatus(invoice));
}

async function updateTransactionMetadata(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  transaction: TransactionRow,
  metadata: Record<string, unknown>,
  invoice: string
) {
  await supabase.from('customer_balance_transactions').update({ metadata }).eq('id', transaction.id);
  const updated: TransactionRow = {
    id: transaction.id,
    metadata
  };
  setCached(`subscription:sakurupiah:txn:id:${transaction.id}`, updated, TXN_CACHE_TTL_MS);
  setCached(`subscription:sakurupiah:txn:invoice:${invoice}`, updated, TXN_CACHE_TTL_MS);
}

export async function POST(request: NextRequest) {
  try {
    const { invoice, userId, transactionId } = await request.json();

    logger.dev('[CheckPayment] Checking Sakurupiah payment status:', {
      invoice,
      userId,
      transactionId
    });

    if (!invoice && !transactionId) {
      return NextResponse.json({ success: false, error: 'Missing invoice or transaction ID' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    let transaction: TransactionRow | null = null;
    if (transactionId) {
      transaction = await getTransactionById(supabase, transactionId);
      if (!transaction) {
        return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
      }
    } else if (invoice) {
      transaction = await getTransactionByInvoice(supabase, invoice);
      if (!transaction) {
        return NextResponse.json({ success: false, error: 'Transaction not found by invoice' }, { status: 404 });
      }
    }

    if (!transaction) {
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    const transactionMetadata = asObject(transaction.metadata);
    const sakurupiahInvoiceRaw = transactionMetadata.sakurupiah_trx_id;
    const sakurupiahInvoice = typeof sakurupiahInvoiceRaw === 'string' ? sakurupiahInvoiceRaw : '';

    if (!sakurupiahInvoice) {
      return NextResponse.json({ success: false, error: 'No Sakurupiah invoice found in transaction' }, { status: 400 });
    }

    logger.dev('[CheckPayment] Found transaction:', {
      id: transaction.id,
      invoice: sakurupiahInvoice,
      current_status: transactionMetadata.payment_status
    });

    if (transactionMetadata.payment_status === 'completed' || transactionMetadata.payment_status === 'paid') {
      logger.dev('[CheckPayment] Payment already completed');

      return NextResponse.json({
        success: true,
        payment_status: 'completed',
        subscription_activated: true,
        already_processed: true,
        message: 'Payment already completed'
      });
    }

    const statusResult = await getSakurupiahPaymentStatusCached(sakurupiahInvoice);

    if (!statusResult.success) {
      logger.error('[CheckPayment] Sakurupiah API error:', statusResult.error);
      return NextResponse.json(
        {
          error: 'Failed to check payment status',
          details: statusResult.error
        },
        { status: statusResult.status || 503 }
      );
    }

    const statusData = (statusResult.data || {}) as Record<string, unknown>;
    const paymentStatus = extractStatus(statusData);

    logger.dev('[CheckPayment] Sakurupiah status:', paymentStatus);

    const isCompleted = isPaymentCompleted(paymentStatus);

    if (isCompleted) {
      logger.dev('[CheckPayment] Payment completed! Activating subscription...');

      const planSlugRaw = transactionMetadata.plan_slug;
      const planUserIdRaw = transactionMetadata.user_id;
      const planSlug = typeof planSlugRaw === 'string' ? planSlugRaw : '';
      const planUserId = typeof planUserIdRaw === 'string' ? planUserIdRaw : '';

      if (!planSlug || !planUserId) {
        logger.error('[CheckPayment] Missing plan info in transaction metadata');
        return NextResponse.json({ success: false, error: 'Invalid transaction metadata' }, { status: 400 });
      }

      const userProfile = await getProfileByAuthUserId(supabase, planUserId);
      if (!userProfile) {
        logger.error('[CheckPayment] Profile not found for auth user:', planUserId);
        return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 404 });
      }

      const profileId = userProfile.id;

      const plan = await getPlanBySlug(supabase, planSlug);

      if (!plan) {
        logger.error('[CheckPayment] Plan not found:', planSlug);
        return NextResponse.json({ success: false, error: 'Plan not found' }, { status: 404 });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const endDate = new Date(now);
      if (plan.billing_cycle === 'monthly') {
        endDate.setMonth(endDate.getMonth() + 1);
      } else if (plan.billing_cycle === 'yearly') {
        endDate.setFullYear(endDate.getFullYear() + 1);
      } else {
        endDate.setDate(endDate.getDate() + 30);
      }

      const endDateIso = endDate.toISOString();
      await updateTransactionMetadata(
        supabase,
        transaction,
        {
          ...transactionMetadata,
          payment_status: 'completed',
          completed_at: nowIso,
          sakurupiah_status: paymentStatus
        },
        sakurupiahInvoice
      );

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
            is_trial: false,
            next_billing_date: endDateIso,
            updated_at: nowIso
          })
          .eq('id', existingSubscription.id);

        logger.dev('[CheckPayment] Subscription updated:', existingSubscription.id);
      } else {
        const { data: newSubscription } = await supabase
          .from('user_subscriptions')
          .insert({
            user_id: profileId,
            plan_id: plan.id,
            status: 'active',
            current_period_start: nowIso,
            current_period_end: endDateIso,
            is_trial: false,
            next_billing_date: endDateIso,
            auto_renew: true
          })
          .select()
          .single();

        logger.dev('[CheckPayment] New subscription created:', newSubscription?.id);
      }

      logger.dev('[CheckPayment] Syncing profile subscription info...');

      const normalizedSlug = normalizePlanSlug(planSlug);
      logger.dev('[CheckPayment] Normalized plan slug:', { original: planSlug, normalized: normalizedSlug });

      let profileUpdateSuccess = false;
      let profileUpdateAttempts = 0;
      const maxProfileUpdateAttempts = 3;

      while (!profileUpdateSuccess && profileUpdateAttempts < maxProfileUpdateAttempts) {
        profileUpdateAttempts++;
        logger.dev(`[CheckPayment] Profile update attempt ${profileUpdateAttempts}/${maxProfileUpdateAttempts}`);

        const { data: updatedProfile, error: profileUpdateError } = await supabase
          .from('profiles')
          .update({
            subscription_plan: normalizedSlug,
            subscription_status: 'active',
            subscription_expires_at: endDateIso,
            updated_at: nowIso
          })
          .eq('user_id', planUserId)
          .select()
          .single();

        if (profileUpdateError) {
          logger.error(`[CheckPayment] Profile update error (attempt ${profileUpdateAttempts}):`, profileUpdateError);
          if (profileUpdateAttempts < maxProfileUpdateAttempts) {
            await new Promise(resolve => setTimeout(resolve, profileUpdateAttempts * 500));
          }
        } else if (updatedProfile) {
          logger.dev('[CheckPayment] Profile synced successfully:', {
            user_id: planUserId,
            subscription_plan: updatedProfile.subscription_plan,
            subscription_status: updatedProfile.subscription_status
          });
          profileUpdateSuccess = true;
        }
      }

      if (!profileUpdateSuccess) {
        logger.error('[CheckPayment] CRITICAL: Failed to sync profile after', maxProfileUpdateAttempts, 'attempts!');
      }

      return NextResponse.json({
        success: true,
        payment_status: 'completed',
        subscription_activated: true,
        plan: plan.name,
        plan_name: plan.name,
        end_date: endDateIso,
        profile_synced: profileUpdateSuccess,
        message: 'Payment successful! Subscription activated.'
      });
    }

    return NextResponse.json({
      success: true,
      payment_status: 'pending',
      subscription_activated: false,
      message: 'Payment is still pending'
    });
  } catch (error) {
    logger.error('[CheckPayment] Error:', error);
    return NextResponse.json(
      {
        error: 'Failed to check payment status',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
