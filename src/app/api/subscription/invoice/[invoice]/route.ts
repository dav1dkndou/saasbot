import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type TransactionRow = {
  id: string;
  created_at: string;
  amount: number;
  metadata: Record<string, unknown>;
};

type PlanRow = {
  id: string;
  name: string;
  icon: string | null;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const TXN_CACHE_TTL_MS = 30_000;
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

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

async function getTransactionByInvoice(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  invoice: string
): Promise<TransactionRow | null> {
  return fromCache<TransactionRow | null>(`subscription:invoice:txn:${invoice}`, TXN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .or(
        `metadata->>sakurupiah_trx_id.eq.${invoice},metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${invoice},metadata->>sakurupiah_merchant_ref.eq.${invoice}`
      )
      .order('created_at', { ascending: false })
      .limit(1);

    if (error || !data || data.length === 0) {
      return null;
    }

    const transaction = data[0];
    return {
      id: transaction.id,
      created_at: transaction.created_at,
      amount: toNumber(transaction.amount),
      metadata: toRecord(transaction.metadata)
    };
  });
}

async function getPlanById(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  planId: string
): Promise<PlanRow | null> {
  return fromCache<PlanRow | null>(`subscription:invoice:plan:${planId}`, PLAN_CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from('subscription_plans').select('id, name, icon').eq('id', planId).maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as PlanRow;
  });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ invoice: string }> }) {
  try {
    const { invoice } = await params;

    if (!invoice) {
      return NextResponse.json({ success: false, error: 'Invoice ID is required' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();
    const transaction = await getTransactionByInvoice(supabase, invoice);

    if (!transaction) {
      return NextResponse.json({ success: false, error: 'Invoice not found' }, { status: 404 });
    }

    const metadata = toRecord(transaction.metadata);
    const isSubscription = Boolean(metadata.is_subscription || metadata.transaction_type);

    if (!isSubscription) {
      return NextResponse.json({ success: false, error: 'Invalid subscription invoice' }, { status: 400 });
    }

    const planId = toStringOrNull(metadata.plan_id);
    const plan = planId ? await getPlanById(supabase, planId) : null;

    const metadataExpiry = toStringOrNull(metadata.expired_at) || toStringOrNull(metadata.expires_at);
    const fallbackExpiry = new Date(new Date(transaction.created_at).getTime() + 24 * 60 * 60 * 1000).toISOString();
    const expiresAtIso = metadataExpiry || fallbackExpiry;
    const isExpired = String(metadata.payment_status || 'pending') === 'pending' && new Date() > new Date(expiresAtIso);

    const invoiceData = {
      id: transaction.id,
      invoice:
        metadata.sekalipay_ref_id ||
        metadata.sakurupiah_merchant_ref ||
        metadata.sekalipay_invoice ||
        metadata.sakurupiah_trx_id ||
        invoice,
      sekalipay_invoice: metadata.sekalipay_invoice || null,
      sakurupiah_trx_id: metadata.sakurupiah_trx_id || null,
      user_id: metadata.user_id || null,
      plan_slug: metadata.plan_slug || null,
      plan_name: plan?.name || 'Unknown Plan',
      plan_icon: plan?.icon || '',
      total_amount: transaction.amount,
      customer_fee: metadata.fee || metadata.customer_fee || 0,
      total_with_fee: metadata.total || metadata.total_with_fee || transaction.amount,
      payment_status: metadata.payment_status || 'pending',
      payment_method: metadata.payment_code || metadata.payment_method || 'qris',
      created_at: transaction.created_at,
      payment: {
        qr_link: metadata.qr_link || null,
        payment_link: metadata.payment_link || null,
        expires_at: expiresAtIso
      },
      is_expired: isExpired,
      payment_gateway: metadata.sakurupiah_trx_id ? 'sakurupiah' : metadata.sekalipay_invoice ? 'sekalipay' : 'unknown'
    };

    return NextResponse.json({
      success: true,
      invoice: invoiceData
    });
  } catch (error) {
    logger.error('[SubscriptionInvoice] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to fetch invoice',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
