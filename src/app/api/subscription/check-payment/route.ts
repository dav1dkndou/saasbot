import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { normalizePlanSlug } from '@/lib/plan-helpers';
import { successResponse, errorResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type TransactionRow = {
  id: string;
  metadata: Record<string, unknown> | null;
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

type GatewayStatusResult = {
  status: boolean;
  data: unknown;
  message?: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const TXN_CACHE_TTL_MS = 30_000;
const PLAN_CACHE_TTL_MS = 300_000;
const PROFILE_CACHE_TTL_MS = 60_000;
const PAYMENT_STATUS_TTL_MS = 15_000;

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

async function getTransactionByInvoice(supabase: ReturnType<typeof createServiceRoleSupabase>, invoice: string): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:txn:invoice:${invoice}`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .or(`metadata->>sekalipay_invoice.eq.${invoice},metadata->>sakurupiah_trx_id.eq.${invoice}`)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return {
      id: data.id,
      metadata: asObject(data.metadata)
    } as TransactionRow;
  });
}

async function getTransactionById(supabase: ReturnType<typeof createServiceRoleSupabase>, transactionId: string): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:txn:id:${transactionId}`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('customer_balance_transactions').select('*').eq('id', transactionId).maybeSingle();

    if (error || !data) {
      return null;
    }

    return {
      id: data.id,
      metadata: asObject(data.metadata)
    } as TransactionRow;
  });
}

async function getActivationTransaction(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  invoice: string,
  transactionId?: string
): Promise<TransactionRow | null> {
  if (transactionId) {
    const byId = await getTransactionById(supabase, transactionId);
    if (byId) {
      return byId;
    }
  }

  const byInvoice = await getTransactionByInvoice(supabase, invoice);
  if (byInvoice) {
    return byInvoice;
  }

  const { data } = await supabase
    .from('customer_balance_transactions')
    .select('*')
    .eq('reference_type', 'top_up')
    .order('created_at', { ascending: false })
    .limit(50);

  if (!data) {
    return null;
  }

  const matched = data.find(txn => {
    const metadata = asObject(txn.metadata);
    const sekali = metadata.sekalipay_invoice;
    const toko = metadata.tokopay_invoice;
    if (sekali === invoice || toko === invoice) {
      return true;
    }
    return JSON.stringify(metadata).includes(invoice);
  });

  if (!matched) {
    return null;
  }

  const result: TransactionRow = {
    id: matched.id,
    metadata: asObject(matched.metadata)
  };
  setCached(`subscription:txn:id:${result.id}`, result, TXN_CACHE_TTL_MS);
  setCached(`subscription:txn:invoice:${invoice}`, result, TXN_CACHE_TTL_MS);
  return result;
}

async function getProfileByAuthUserId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  authUserId: string
): Promise<ProfileRow | null> {
  return fromCache<ProfileRow | null>(`subscription:profile:${authUserId}`, PROFILE_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('profiles').select('id').eq('user_id', authUserId).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as ProfileRow;
  });
}

async function getPlanBySlug(supabase: ReturnType<typeof createServiceRoleSupabase>, planSlug: string): Promise<PlanRow | null> {
  return fromCache<PlanRow | null>(`subscription:plan:${planSlug}`, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('subscription_plans').select('id, name, slug, billing_cycle').eq('slug', planSlug).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as PlanRow;
  });
}

async function getPaymentStatus(invoice: string, isSakurupiah: boolean): Promise<GatewayStatusResult> {
  const cacheKey = `subscription:payment-status:${isSakurupiah ? 'sakurupiah' : 'sekalipay'}:${invoice}`;
  return fromCache<GatewayStatusResult>(cacheKey, PAYMENT_STATUS_TTL_MS, async () => {
    if (isSakurupiah) {
      const sakurupiahResult = await getSakurupiahStatus(invoice);
      return {
        status: sakurupiahResult.success,
        data: sakurupiahResult.data,
        message: sakurupiahResult.error
      };
    }
    return (await getSekalipayPaymentStatus(invoice)) as GatewayStatusResult;
  });
}

async function activateSubscriptionFromTransaction(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  invoice: string,
  transaction: TransactionRow
) {
  const metadata = asObject(transaction.metadata);
  const planSlug = typeof metadata.plan_slug === 'string' ? metadata.plan_slug : '';
  const transactionUserId = typeof metadata.user_id === 'string' ? metadata.user_id : '';

  if (!planSlug || !transactionUserId) {
    logger.error('[SubscriptionCheck] Missing subscription metadata');
    return errorResponse('Invalid subscription transaction', 400);
  }

  const profile = await getProfileByAuthUserId(supabase, transactionUserId);
  if (!profile) {
    logger.error('[SubscriptionCheck] Profile not found for user:', transactionUserId);
    return errorResponse('User profile not found', 400);
  }

  const plan = await getPlanBySlug(supabase, planSlug);
  if (!plan) {
    logger.error('[SubscriptionCheck] Plan not found:', planSlug);
    return errorResponse('Plan not found', 400);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const periodDays = plan.billing_cycle === 'yearly' ? 365 : 30;
  const endDateIso = new Date(now.getTime() + periodDays * 24 * 60 * 60 * 1000).toISOString();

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
      logger.error('[SubscriptionCheck] Failed to update subscription:', updateError);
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
      logger.error('[SubscriptionCheck] Failed to create subscription:', createError);
      throw createError;
    }

    subscriptionData = newSub as Record<string, unknown>;
  }

  logger.dev('[SubscriptionCheck] Subscription activated:', subscriptionData);

  const normalizedSlug = normalizePlanSlug(planSlug);
  let profileUpdateSuccess = false;
  let profileUpdateAttempts = 0;
  const maxProfileUpdateAttempts = 3;

  while (!profileUpdateSuccess && profileUpdateAttempts < maxProfileUpdateAttempts) {
    profileUpdateAttempts++;
    logger.dev(`[SubscriptionCheck] Profile update attempt ${profileUpdateAttempts}/${maxProfileUpdateAttempts}`);

    const { data: updatedProfile, error: profileUpdateError } = await supabase
      .from('profiles')
      .update({
        subscription_plan: normalizedSlug,
        subscription_status: 'active',
        subscription_expires_at: endDateIso,
        updated_at: nowIso
      })
      .eq('id', profile.id)
      .select()
      .single();

    if (profileUpdateError) {
      logger.error(`[SubscriptionCheck] Profile update error (attempt ${profileUpdateAttempts}):`, profileUpdateError);
      if (profileUpdateAttempts < maxProfileUpdateAttempts) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } else if (updatedProfile) {
      profileUpdateSuccess = true;
    }
  }

  if (!profileUpdateSuccess) {
    logger.error('[SubscriptionCheck] CRITICAL: Failed to sync profile after multiple attempts!');
    try {
      const { error: finalError } = await supabase
        .from('profiles')
        .update({
          subscription_plan: normalizedSlug,
          subscription_status: 'active',
          subscription_expires_at: endDateIso,
          updated_at: nowIso
        })
        .eq('id', profile.id);

      if (!finalError) {
        profileUpdateSuccess = true;
      }
    } catch (finalErr) {
      logger.error('[SubscriptionCheck] Final profile sync attempt failed:', finalErr);
    }
  }

  const updatedMetadata = {
    ...metadata,
    payment_status: 'completed',
    processed_at: nowIso,
    subscription_activated: true,
    manual_check: true
  };

  await supabase
    .from('customer_balance_transactions')
    .update({ metadata: updatedMetadata })
    .eq('id', transaction.id);

  const updatedTransaction: TransactionRow = {
    id: transaction.id,
    metadata: updatedMetadata
  };

  setCached(`subscription:txn:id:${transaction.id}`, updatedTransaction, TXN_CACHE_TTL_MS);
  setCached(`subscription:txn:invoice:${invoice}`, updatedTransaction, TXN_CACHE_TTL_MS);

  return successResponse({
    message: 'Subscription activated successfully!',
    payment_status: 'completed',
    subscription_activated: true,
    plan: planSlug,
    subscription_id: subscriptionData?.id,
    expires_at: subscriptionData?.current_period_end,
    next_billing_date: subscriptionData?.next_billing_date,
    profile_synced: profileUpdateSuccess
  });
}

export async function POST(request: NextRequest) {
  try {
    const { invoice, userId, transactionId, forceComplete } = await request.json();

    logger.dev('[SubscriptionCheck] Manual payment check for:', { invoice, userId, transactionId, forceComplete });

    if (!invoice) {
      return errorResponse('Invoice is required', 400);
    }

    const supabase = createServiceRoleSupabase();

    const txnData = await getTransactionByInvoice(supabase, invoice);

    if (!txnData) {
      logger.error('[SubscriptionCheck] Transaction not found for invoice:', invoice);
      return errorResponse('Transaction not found', 404);
    }

    const txnMetadata = asObject(txnData.metadata);
    const isSekalipay = !!txnMetadata?.sekalipay_invoice;
    const isSakurupiah = !!txnMetadata?.sakurupiah_trx_id;

    logger.dev('[SubscriptionCheck] Gateway detected:', {
      isSekalipay,
      isSakurupiah,
      invoice: txnMetadata?.sekalipay_invoice || txnMetadata?.sakurupiah_trx_id
    });

    let paymentStatusResult: GatewayStatusResult;
    try {
      logger.dev('[SubscriptionCheck] Checking payment status via gateway for invoice:', invoice);
      paymentStatusResult = await getPaymentStatus(invoice, isSakurupiah);
      logger.dev('[SubscriptionCheck] Proxy response:', paymentStatusResult);
    } catch (error) {
      logger.error('[SubscriptionCheck] Payment gateway proxy error:', (error instanceof Error ? error.message : String(error)));
      return errorResponse('Payment gateway timeout. Please try again.', 504);
    }

    if (!paymentStatusResult.status) {
      logger.error('[SubscriptionCheck] Sekalipay API error:', paymentStatusResult.message);
      return errorResponse('Failed to check payment status', 500);
    }

    const paymentData = (paymentStatusResult.data || {}) as Record<string, unknown>;
    logger.dev('[SubscriptionCheck] Payment status data:', paymentData);

    const paymentStatus = paymentData.status;
    let isCompleted = paymentStatus === 'completed' || paymentStatus === 'paid';

    if (forceComplete && !isCompleted) {
      logger.dev('[SubscriptionCheck] Force completing payment due to manual override');
      isCompleted = true;
    }

    if (!isCompleted && paymentData) {
      const createdAtRaw = paymentData.created_at;
      const createdAt = typeof createdAtRaw === 'string' || typeof createdAtRaw === 'number'
        ? new Date(createdAtRaw)
        : new Date();
      const now = new Date();
      const minutesAgo = (now.getTime() - createdAt.getTime()) / (1000 * 60);

      const paymentLink = typeof paymentData.payment_link === 'string' ? paymentData.payment_link : '';
      const qrLink = typeof paymentData.qr_link === 'string' ? paymentData.qr_link : '';
      const hasSekalipayLinks = paymentLink.includes('sekalipay') || qrLink.includes('sekalipay');

      if (minutesAgo > 10 && hasSekalipayLinks) {
        logger.dev('[SubscriptionCheck] Payment older than 10 minutes with Sekalipay links - potential sync issue');
        logger.dev('[SubscriptionCheck] Payment age:', minutesAgo.toFixed(1), 'minutes');
      }
    }

    if (isCompleted) {
      logger.dev('[SubscriptionCheck] Payment completed! Triggering activation...');
      logger.dev('[SubscriptionCheck] Searching for transaction with invoice:', invoice, 'transactionId:', transactionId);

      const transaction = await getActivationTransaction(
        supabase,
        invoice,
        typeof transactionId === 'string' ? transactionId : undefined
      );

      if (!transaction) {
        logger.error('[SubscriptionCheck] Transaction not found for activation');
        return errorResponse('Transaction not found', 404);
      }

      const metadata = asObject(transaction.metadata);
      if (metadata.is_subscription) {
        logger.dev('[SubscriptionCheck] Activating subscription directly');
        try {
          return await activateSubscriptionFromTransaction(supabase, invoice, transaction);
        } catch (activationError) {
          logger.error('[SubscriptionCheck] Activation error:', activationError);
          return errorResponse('Failed to activate subscription', 500);
        }
      }
    }

    return successResponse({
      payment_status: paymentStatus,
      is_completed: isCompleted,
      message: isCompleted ? 'Payment completed' : 'Payment still pending'
    });
  } catch (error) {
    logger.error('[SubscriptionCheck] Check error:', error);
    return errorResponse('Failed to check payment status', 500);
  }
}
