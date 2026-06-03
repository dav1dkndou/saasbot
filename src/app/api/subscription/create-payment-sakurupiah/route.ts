import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createSakurupiahInvoice } from '@/lib/sakurupiah-proxy';
import { successResponse, errorResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type PlanRow = {
  id: string;
  slug: string;
  name: string;
  price: number;
};

type ProfileRow = {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const PLAN_CACHE_TTL_MS = 300_000;
const PROFILE_CACHE_TTL_MS = 60_000;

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

const toRecord = (value: unknown): Record<string, unknown> => {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
};

const toStringOrNull = (value: unknown): string | null => {
  return typeof value === 'string' && value.trim() ? value : null;
};

const extractTransactionData = (payload: Record<string, unknown>): Record<string, unknown> => {
  const nested = payload.data;

  if (Array.isArray(nested)) {
    const first = nested[0];
    return toRecord(first);
  }

  if (nested && typeof nested === 'object') {
    return nested as Record<string, unknown>;
  }

  return payload;
};

const toNullableInt = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? null : parsed;
  }

  return null;
};

function getPaymentMethodByAmount(amount: number): string | null {
  if (amount < 500) {
    return 'QRISC';
  }
  if (amount <= 2_000_000) {
    return 'QRIS';
  }
  if (amount <= 4_000_000) {
    return 'QRISC';
  }
  return null;
}

async function getPlanBySlugCandidates(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  planSlug: string
): Promise<PlanRow | null> {
  const normalizedCandidates = planSlug.includes('_')
    ? [planSlug]
    : [`${planSlug}_monthly`, `${planSlug}_yearly`, planSlug];

  const cacheKey = `subscription:create-payment-sakurupiah:plan:${normalizedCandidates.join('|')}`;

  return fromCache<PlanRow | null>(cacheKey, PLAN_CACHE_TTL_MS, async () => {
    const { data: plans, error } = await supabase
      .from('subscription_plans')
      .select('id, slug, name, price')
      .in('slug', normalizedCandidates);

    if (error || !plans || plans.length === 0) {
      return null;
    }

    const sorted = plans.sort((a, b) => normalizedCandidates.indexOf(a.slug) - normalizedCandidates.indexOf(b.slug));
    return sorted[0] as PlanRow;
  });
}

async function getProfileByUserId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  userId: string
): Promise<ProfileRow | null> {
  const cacheKey = `subscription:create-payment-sakurupiah:profile:${userId}`;

  return fromCache<ProfileRow | null>(cacheKey, PROFILE_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, phone, full_name')
      .eq('user_id', userId)
      .single();

    if (error || !data) {
      return null;
    }

    return data as ProfileRow;
  });
}

export async function POST(request: NextRequest) {
  try {
    const hasSakurupiahConfig = Boolean(
      process.env.SAKURUPIAH_API_ID &&
        process.env.SAKURUPIAH_API_KEY &&
        process.env.SAKURUPIAH_BASE_URL &&
        /^https?:\/\//.test(process.env.SAKURUPIAH_BASE_URL)
    );

    if (!hasSakurupiahConfig) {
      logger.error('[SubscriptionPayment] Sakurupiah gateway is not configured');
      return errorResponse('Sakurupiah gateway is not configured', 503);
    }

    const body = await request.json();
    const userId = typeof body.userId === 'string' ? body.userId : '';
    const planSlug = typeof body.planSlug === 'string' ? body.planSlug : '';

    logger.dev('[SubscriptionPayment] Creating Sakurupiah payment:', {
      userId,
      planSlug,
      timestamp: new Date().toISOString()
    });

    if (!userId || !planSlug) {
      logger.error('[SubscriptionPayment] Missing required fields');
      return errorResponse('Missing required fields', 400);
    }

    const supabase = createServiceRoleSupabase();
    const plan = await getPlanBySlugCandidates(supabase, planSlug);

    if (!plan) {
      return errorResponse('Invalid plan', 400);
    }

    const profile = await getProfileByUserId(supabase, userId);
    if (!profile) {
      return errorResponse('User not found', 400);
    }

    const amount = Number(plan.price);
    const paymentMethod = getPaymentMethodByAmount(amount);

    if (!paymentMethod) {
      return errorResponse('Amount exceeds maximum limit of Rp 4,000,000', 400);
    }

    const feePercentage = 0.007;
    const nowIso = new Date().toISOString();
    const refId = `SUB-${profile.id.substring(0, 8)}-${Date.now()}`;

    const { data: transaction, error: transactionError } = await supabase
      .from('customer_balance_transactions')
      .insert({
        customer_id: null,
        telegram_user_id: 0,
        type: 'debit',
        amount,
        balance_before: 0,
        balance_after: 0,
        description: `Subscription payment: ${plan.name}`,
        reference_type: 'top_up',
        reference_id: null,
        metadata: {
          sakurupiah_merchant_ref: refId,
          payment_status: 'draft',
          payment_method: paymentMethod,
          fee_percentage: feePercentage,
          fee_bearer: 'customer',
          gateway: 'sakurupiah',
          plan_id: plan.id,
          plan_slug: plan.slug,
          user_id: userId,
          type: 'subscription_payment',
          transaction_category: 'subscription',
          is_subscription: true,
          original_ref_type: 'subscription',
          created_at: nowIso
        }
      })
      .select()
      .single();

    if (transactionError || !transaction) {
      logger.error('[SubscriptionPayment] Transaction creation error:', transactionError);
      return errorResponse('Failed to create payment record', 500);
    }

    const phoneNumber = profile.phone || process.env.DEFAULT_PHONE_FALLBACK || '628000000000';

    const sakurupiahResult = await createSakurupiahInvoice({
      user_id: 1,
      ref_id: refId,
      method: paymentMethod,
      amount,
      phone: phoneNumber,
      name: profile.full_name || 'Customer',
      email: profile.email || 'customer@example.com',
      merchant_fee: 2
    });

    if (!sakurupiahResult.success) {
      await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...toRecord(transaction.metadata),
            payment_status: 'failed',
            gateway_error: sakurupiahResult.error
          }
        })
        .eq('id', transaction.id);

      logger.error('[SubscriptionPayment] Sakurupiah API error:', sakurupiahResult.error);
      return errorResponse('Payment gateway error', sakurupiahResult.status || 503);
    }

    const sakurupiahData = toRecord(sakurupiahResult.data);
    const transactionData = extractTransactionData(sakurupiahData);

    const qrLink =
      toStringOrNull(transactionData.qr) ||
      toStringOrNull(transactionData.qr_link) ||
      toStringOrNull(transactionData.qr_code) ||
      toStringOrNull(transactionData.qrcode_url);

    const paymentLink =
      toStringOrNull(transactionData.checkout_url) ||
      toStringOrNull(transactionData.payment_link) ||
      toStringOrNull(transactionData.payment_url);

    if (!qrLink && !paymentLink) {
      await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...toRecord(transaction.metadata),
            payment_status: 'failed',
            gateway_error: 'No payment links'
          }
        })
        .eq('id', transaction.id);

      logger.error('[SubscriptionPayment] No payment links in response');
      return errorResponse('No payment method available', 502);
    }

    const sakurupiahFee = toNullableInt(transactionData.fee);
    const sakurupiahTotal = toNullableInt(transactionData.total);
    const customerFee = sakurupiahFee ?? Math.ceil(amount * feePercentage);
    const totalWithFee = sakurupiahTotal ?? amount + customerFee;

    await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: {
          ...toRecord(transaction.metadata),
          sakurupiah_trx_id: transactionData.trx_id,
          payment_status: 'pending',
          customer_fee: customerFee,
          total_with_fee: totalWithFee,
          qr_link: qrLink,
          payment_link: paymentLink
        }
      })
      .eq('id', transaction.id);

    return successResponse({
      invoice: refId,
      sakurupiah_trx_id: transactionData.trx_id,
      ref_id: refId,
      amount,
      customer_fee: customerFee,
      total_amount: totalWithFee,
      fee_percentage: '0.70%',
      payment_method: paymentMethod,
      qr_link: qrLink,
      qr_url: qrLink,
      payment_link: paymentLink,
      qr_code: qrLink,
      payment_url: paymentLink,
      transaction_id: transaction.id,
      plan_name: plan.name,
      status: sakurupiahData.status || 'pending',
      expires_at: null,
      created_at: new Date().toISOString()
    });
  } catch (error) {
    logger.error('[SubscriptionPayment] Error:', error);
    return errorResponse('Failed to create payment', 500);
  }
}
