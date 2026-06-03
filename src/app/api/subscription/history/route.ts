import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { cookies } from 'next/headers';
import { createServerComponentClient } from '@supabase/auth-helpers-nextjs';
import { successResponse, errorResponse } from '@/features/common';

export const dynamic = 'force-dynamic';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type HistoryItem = {
  id: string;
  invoice: unknown;
  gateway_invoice: unknown;
  plan_name: string;
  plan_slug: unknown;
  amount: number;
  fee: unknown;
  total: unknown;
  status: string;
  payment_gateway: unknown;
  payment_method: unknown;
  created_at: unknown;
  completed_at: unknown;
  expired_at: unknown;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const HISTORY_CACHE_TTL_MS = 20_000;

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

function getPlanName(slug: string): string {
  if (!slug) {
    return 'Unknown';
  }
  return slug
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function computeStatus(paymentStatus: string, expiredAt: unknown, now: Date): string {
  if (paymentStatus !== 'pending') {
    return paymentStatus;
  }

  if (typeof expiredAt !== 'string' || !expiredAt) {
    return paymentStatus;
  }

  const expiryDate = new Date(expiredAt);
  if (Number.isNaN(expiryDate.getTime())) {
    return paymentStatus;
  }

  return now > expiryDate ? 'expired' : paymentStatus;
}

function buildHistoryItems(allTransactions: unknown[], now: Date): HistoryItem[] {
  return allTransactions.map(txRaw => {
    const tx = toRecord(txRaw);
    const metadata = toRecord(tx.metadata);
    const expiredAt = metadata.expired_at || metadata.expires_at;
    const paymentStatus = typeof metadata.payment_status === 'string' ? metadata.payment_status : 'pending';
    const computedStatus = computeStatus(paymentStatus, expiredAt, now);

    return {
      id: String(tx.id || ''),
      invoice:
        metadata.sekalipay_ref_id ||
        metadata.sakurupiah_merchant_ref ||
        metadata.sekalipay_invoice ||
        metadata.sakurupiah_trx_id ||
        null,
      gateway_invoice: metadata.sekalipay_invoice || metadata.sakurupiah_trx_id || null,
      plan_name: typeof metadata.plan_name === 'string' ? metadata.plan_name : getPlanName(typeof metadata.plan_slug === 'string' ? metadata.plan_slug : ''),
      plan_slug: metadata.plan_slug || null,
      amount: toNumber(tx.amount),
      fee: metadata.fee || metadata.customer_fee || 0,
      total: metadata.total || metadata.total_with_fee || toNumber(tx.amount),
      status: computedStatus,
      payment_gateway: metadata.gateway || (metadata.sekalipay_invoice ? 'sekalipay' : 'sakurupiah'),
      payment_method: metadata.payment_code || metadata.payment_method || 'QRIS',
      created_at: tx.created_at || null,
      completed_at: metadata.completed_at || null,
      expired_at: expiredAt || null
    };
  });
}

function applyStatusFilter(history: HistoryItem[], statusFilter: string): HistoryItem[] {
  if (statusFilter === 'expired') {
    return history.filter(h => h.status === 'expired');
  }
  if (statusFilter === 'pending') {
    return history.filter(h => h.status === 'pending');
  }
  if (statusFilter === 'completed') {
    return history.filter(h => h.status === 'completed');
  }
  return history;
}

async function getUserIdFromAuth(): Promise<string | null> {
  const supabaseAuth = createServerComponentClient({
    cookies: async () => cookies()
  });
  const {
    data: { user }
  } = await supabaseAuth.auth.getUser();

  return user?.id || null;
}

export async function GET(request: NextRequest) {
  try {
    const userId = await getUserIdFromAuth();

    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const { searchParams } = new URL(request.url);
    const page = Number.parseInt(searchParams.get('page') || '1', 10);
    const limit = Number.parseInt(searchParams.get('limit') || '10', 10);
    const statusFilter = searchParams.get('status') || 'all';

    const safePage = Number.isFinite(page) && page > 0 ? page : 1;
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 10;
    const offset = (safePage - 1) * safeLimit;

    logger.dev('[SubscriptionHistory] Fetching history:', { userId, page: safePage, status: statusFilter });

    const cacheKey = `subscription:history:${userId}:${safePage}:${safeLimit}:${statusFilter}`;

    const payload = await fromCache(cacheKey, HISTORY_CACHE_TTL_MS, async () => {
      const supabase = createServiceRoleSupabase();
      let query = supabase
        .from('customer_balance_transactions')
        .select('*', { count: 'exact' })
        .eq('metadata->>is_subscription', 'true')
        .eq('metadata->>user_id', userId);

      if (statusFilter === 'completed') {
        query = query.eq('metadata->>payment_status', 'completed');
      } else if (statusFilter === 'pending' || statusFilter === 'expired') {
        query = query.eq('metadata->>payment_status', 'pending');
      }

      const { data: allTransactions, error } = await query.order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      const now = new Date();
      const allHistory = buildHistoryItems((allTransactions || []) as unknown[], now);
      const filtered = applyStatusFilter(allHistory, statusFilter);

      const totalFiltered = filtered.length;
      const history = filtered.slice(offset, offset + safeLimit);
      const totalPages = Math.ceil(totalFiltered / safeLimit);

      return {
        history,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total: totalFiltered,
          totalPages,
          hasMore: safePage < totalPages
        }
      };
    });

    return successResponse(payload);
  } catch (error) {
    logger.error('[SubscriptionHistory] Error:', error);
    return errorResponse('Internal server error', 500);
  }
}
