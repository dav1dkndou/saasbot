import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { initSupabaseQueryBuilder } from '@/lib/supabase-query-builder';
import { serverCache, CACHE_TTL } from '@/lib/cache';
import { withErrorHandler, errorResponse, paginatedResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CachedStoreData = {
  stores: StoreDirectoryItem[];
  timestamp: number;
};

type StoreBaseRow = {
  id: string;
};

type StoreStats = {
  total_items_sold: number;
  products: number;
};

type StoreDirectoryItem = {
  created_at: string;
  stats: StoreStats;
} & Record<string, unknown>;

function parsePositiveInt(value: string | null, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return parsed;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function toStoreDirectoryItem(value: unknown): StoreDirectoryItem | null {
  const record = asRecord(value);
  if (!record) {
    return null;
  }

  const createdAt = typeof record.created_at === 'string' ? record.created_at : '';
  const statsRecord = asRecord(record.stats);
  const stats: StoreStats = {
    total_items_sold: toNumber(statsRecord?.total_items_sold),
    products: toNumber(statsRecord?.products)
  };

  return {
    ...record,
    created_at: createdAt,
    stats
  };
}

function sortStores(stores: StoreDirectoryItem[]): StoreDirectoryItem[] {
  return stores.sort((a, b) => {
    const orderDiff = b.stats.total_items_sold - a.stats.total_items_sold;
    if (orderDiff !== 0) {
      return orderDiff;
    }

    const productDiff = b.stats.products - a.stats.products;
    if (productDiff !== 0) {
      return productDiff;
    }

    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const page = parsePositiveInt(searchParams.get('page'), 1);
  const limit = parsePositiveInt(searchParams.get('limit'), 12);
  const search = (searchParams.get('search') || '').trim();

  const supabase = createServiceRoleSupabase();
  const listCacheKey = `stores:list:${search || 'all'}`;

  let sortedStores: StoreDirectoryItem[] = [];
  const cached = await serverCache.get<CachedStoreData>(listCacheKey);

  if (cached?.stores) {
    sortedStores = cached.stores;
    if (process.env.NODE_ENV === 'development') {
      logger.dev('[API] Stores from cache:', sortedStores.length);
    }
  } else {
    if (process.env.NODE_ENV === 'development') {
      logger.dev('[API] Stores cache miss, fetching from DB');
    }

    let query = supabase
      .from('stores')
      .select(
        `
          id,
          name,
          description,
          logo_url,
          created_at,
          user_id,
          bot_id
        `
      )
      .eq('status', 'active');

    if (search) {
      query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
    }

    const { data: allStores, error } = await query;

    if (error) {
      logger.error(' [API] Error fetching stores:', error);
      return errorResponse('Failed to fetch stores', 500);
    }

    const baseRows = (allStores ?? []) as StoreBaseRow[];
    const storeIds = baseRows.map((store) => store.id);

    const qb = initSupabaseQueryBuilder();
    const { data: storesWithDetails, error: detailsError } = await qb.getStoresWithDetails(storeIds);

    if (detailsError) {
      logger.error('[API] Error fetching store details:', detailsError);
      return errorResponse('Failed to fetch store details', 500);
    }

    const typedStores = (storesWithDetails ?? [])
      .map((value) => toStoreDirectoryItem(value))
      .filter((value): value is StoreDirectoryItem => value !== null);

    sortedStores = sortStores(typedStores);

    serverCache
      .set(listCacheKey, { stores: sortedStores, timestamp: Date.now() }, { ttl: CACHE_TTL.STORES_LIST })
      .catch(() => {});

    if (process.env.NODE_ENV === 'development') {
      logger.dev('[API] Cached', sortedStores.length, 'stores');
    }
  }

  const offset = (page - 1) * limit;
  const paginatedStores = sortedStores.slice(offset, offset + limit);
  const totalCount = sortedStores.length;

  return paginatedResponse(paginatedStores, { total: totalCount, limit, offset }, 'data');
});
