import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createSekalipayPayment, getSekalipayPaymentMethods } from '@/lib/sekalipay-proxy';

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

type SekalipayMethod = {
  payment_code?: string;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const PLAN_CACHE_TTL_MS = 300_000;
const PROFILE_CACHE_TTL_MS = 60_000;
const METHODS_CACHE_TTL_MS = 60_000;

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

function toStringOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function uniqueStringArray(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

async function getPlanBySlugCandidates(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  rawPlanSlug: string
): Promise<PlanRow | null> {
  const planSlug = String(rawPlanSlug);
  const candidates = planSlug.includes('_')
    ? [planSlug]
    : [`${planSlug}_monthly`, `${planSlug}_yearly`, planSlug];

  const cacheKey = `subscription:create-payment-sekalipay:plan:${candidates.join('|')}`;

  return fromCache<PlanRow | null>(cacheKey, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('subscription_plans').select('id, slug, name, price').in('slug', candidates);

    if (error || !data || data.length === 0) {
      return null;
    }

    const sorted = data.sort((a, b) => candidates.indexOf(a.slug) - candidates.indexOf(b.slug));
    return sorted[0] as PlanRow;
  });
}

async function getProfileByUserId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  userId: string
): Promise<ProfileRow | null> {
  return fromCache<ProfileRow | null>(`subscription:create-payment-sekalipay:profile:${userId}`, PROFILE_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('profiles').select('id, email, phone, full_name').eq('user_id', userId).single();

    if (error || !data) {
      return null;
    }

    return data as ProfileRow;
  });
}

async function getAvailablePaymentCodes(): Promise<string[]> {
  return fromCache<string[]>('subscription:create-payment-sekalipay:methods', METHODS_CACHE_TTL_MS, async () => {
    const methods = await getSekalipayPaymentMethods();
    const data = (methods?.data || []) as SekalipayMethod[];
    return uniqueStringArray(data.map(m => toStringOrEmpty(m.payment_code)));
  });
}

function buildPreferredFallbackCodes(availableCodes: string[], initialCode: string): string[] {
  const preferredOrder = ['QRIS', 'QRIS_CUSTOM', 'QRISREALTIME', 'ORKUT_QRIS'];
  const orderedCandidates = [
    ...preferredOrder.filter(code => availableCodes.includes(code)),
    ...availableCodes.filter(code => !preferredOrder.includes(code))
  ];

  return orderedCandidates.filter(code => code !== initialCode);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const userId = toStringOrEmpty(body.userId);
    const planSlug = toStringOrEmpty(body.planSlug);

    logger.dev('[SubscriptionPayment-Sekalipay] Creating payment:', {
      userId,
      planSlug,
      timestamp: new Date().toISOString()
    });

    if (!userId || !planSlug) {
      return NextResponse.json({ success: false, error: 'Missing userId or planSlug' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const plan = await getPlanBySlugCandidates(supabase, planSlug);
    if (!plan) {
      logger.error('[SubscriptionPayment-Sekalipay] Plan not found:', planSlug);
      return NextResponse.json({ success: false, error: 'Invalid plan' }, { status: 400 });
    }

    const profile = await getProfileByUserId(supabase, userId);
    if (!profile) {
      logger.error('[SubscriptionPayment-Sekalipay] User not found:', userId);
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 400 });
    }

    const timestamp = Date.now();
    const refId = `SUB-${profile.id.substring(0, 8)}-${timestamp}`;

    let paymentCode = 'QRIS';
    try {
      const { getOptimalSekalipayMethod } = await import('@/lib/payment-fee-optimizer');
      paymentCode = await getOptimalSekalipayMethod(plan.price);
    } catch (error) {
      logger.warn('[SubscriptionPayment-Sekalipay] Using default QRIS:', error);
    }

    const paymentPayload = {
      merchant_ref_id: refId,
      amount: plan.price,
      payment_code: paymentCode,
      customer_name: profile.full_name || profile.email?.split('@')[0] || 'User',
      customer_email: profile.email || `user${profile.id}@example.com`,
      customer_phone: profile.phone || `0812${timestamp.toString().slice(-8)}`,
      metadata: {
        user_id: userId,
        plan_slug: plan.slug,
        plan_id: plan.id,
        transaction_type: 'subscription'
      }
    };

    let sekalipayResponse: Awaited<ReturnType<typeof createSekalipayPayment>> | null = null;

    try {
      sekalipayResponse = await createSekalipayPayment(paymentPayload);
    } catch (primaryError) {
      const message = primaryError instanceof Error ? primaryError.message : String(primaryError);
      const isMethodDisabled = /PAYMENT_METHOD_NOT_ENABLED/i.test(message);

      if (!isMethodDisabled) {
        throw primaryError;
      }

      logger.warn('[SubscriptionPayment-Sekalipay] Optimized method disabled, trying fallback');
      const availableCodes = await getAvailablePaymentCodes();

      if (availableCodes.length === 0) {
        throw new Error('PAYMENT_METHOD_NOT_ENABLED');
      }

      const candidates = buildPreferredFallbackCodes(availableCodes, paymentPayload.payment_code);
      let lastError: Error | null = null;

      for (const fallbackCode of candidates) {
        try {
          sekalipayResponse = await createSekalipayPayment({
            ...paymentPayload,
            payment_code: fallbackCode
          });
          break;
        } catch (fallbackError) {
          const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
          const fallbackMethodDisabled = /PAYMENT_METHOD_NOT_ENABLED/i.test(fallbackMessage);

          if (fallbackMethodDisabled) {
            lastError = fallbackError instanceof Error ? fallbackError : new Error(fallbackMessage);
            continue;
          }

          throw fallbackError;
        }
      }

      if (!sekalipayResponse) {
        throw lastError || new Error('PAYMENT_METHOD_NOT_ENABLED');
      }
    }

    if (!sekalipayResponse || !sekalipayResponse.status) {
      logger.error('[SubscriptionPayment-Sekalipay] Payment creation failed:', sekalipayResponse?.message);
      return NextResponse.json({ success: false, error: sekalipayResponse?.message || 'Payment gateway error' }, { status: 500 });
    }

    const paymentData = sekalipayResponse.data;

    const { data: transaction, error: transactionError } = await supabase
      .from('customer_balance_transactions')
      .insert({
        customer_id: null,
        telegram_user_id: 0,
        type: 'debit',
        amount: plan.price,
        balance_before: 0,
        balance_after: 0,
        description: `Subscription payment: ${plan.name}`,
        reference_type: 'top_up',
        reference_id: null,
        metadata: {
          sekalipay_invoice: paymentData.invoice,
          sekalipay_ref_id: refId,
          payment_code: paymentData.payment_code,
          payment_link: paymentData.payment_link,
          qr_link: paymentData.qr_link,
          fee: paymentData.fee,
          total: paymentData.total,
          expired_at: paymentData.expired_at,
          payment_status: 'pending',
          gateway: 'sekalipay',
          plan_id: plan.id,
          plan_slug: plan.slug,
          user_id: userId,
          is_subscription: true,
          transaction_type: 'subscription'
        }
      })
      .select()
      .single();

    if (transactionError || !transaction) {
      logger.error('[SubscriptionPayment-Sekalipay] Transaction record error:', transactionError);
      return NextResponse.json({ success: false, error: 'Failed to create transaction record' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      invoice: refId,
      sekalipay_invoice: paymentData.invoice,
      amount: paymentData.amount,
      fee: paymentData.fee,
      total: paymentData.total,
      payment_code: paymentData.payment_code,
      payment_link: paymentData.payment_link,
      qr_link: paymentData.qr_link,
      qr_url: paymentData.qr_link,
      qr_code: paymentData.qr_link,
      payment_url: paymentData.payment_link,
      expired_at: paymentData.expired_at,
      expires_at: paymentData.expired_at,
      status: paymentData.status,
      transaction_id: transaction.id,
      plan_name: plan.name,
      total_amount: paymentData.total,
      customer_fee: paymentData.fee
    });
  } catch (error) {
    logger.error('[SubscriptionPayment-Sekalipay] Error:', error);
    const message = error instanceof Error ? error.message : String(error);
    const isInvalidSignature = /invalid signature|invalid_signature|missing_signature/i.test(message);
    const isMethodDisabled = /PAYMENT_METHOD_NOT_ENABLED/i.test(message);
    const status = isInvalidSignature ? 502 : isMethodDisabled ? 400 : 500;

    return NextResponse.json(
      {
        success: false,
        error: message || 'Internal server error',
        code: isInvalidSignature ? 'INVALID_SIGNATURE' : isMethodDisabled ? 'PAYMENT_METHOD_NOT_ENABLED' : 'INTERNAL_ERROR'
      },
      { status }
    );
  }
}
