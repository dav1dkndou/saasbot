import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { serverCache, CacheInvalidation, CACHE_TTL } from '@/lib/cache';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type AuthUser = {
  id: string;
};

type VariantRow = {
  id: string;
  is_active: boolean | null;
};

type VariantAccountRow = {
  variant_id: string;
  status: string;
};

type VariantOwnershipRow = {
  id: string;
  metadata?: Record<string, unknown> | null;
};

type VariantStatsData = {
  stockCounts: Record<string, number>;
  soldCounts: Record<string, number>;
  totalStock: number;
  totalSold: number;
  activeVariants: number;
};

type ParsedQueryParams = {
  page: number;
  limit: number;
  productId: string | null;
  storeId: string | null;
  search: string;
  skipCache: boolean;
  offset: number;
};

type VariantCreateBody = {
  product_id?: string;
  name?: string;
  description?: string | null;
  price?: number | string;
  sort_order?: number | string;
  min_order?: number | string;
  is_active?: boolean;
  bulk_pricing?: unknown[] | null;
  telegram_note?: string | null;
};

type VariantUpdateBody = {
  id?: string;
  name?: string;
  description?: string | null;
  price?: number | string;
  sort_order?: number | string;
  min_order?: number | string;
  is_active?: boolean;
  bulk_pricing?: unknown[] | null;
  telegram_note?: string | null;
};

type VariantToggleBody = {
  id?: string;
  is_active?: boolean;
};

const VARIANTS_CACHE_PREFIX = 'variants';
const VARIANT_STATS_CACHE_PREFIX = 'variants:stats';
const OWNERSHIP_CACHE_TTL_MS = 20_000;

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const productOwnershipCache = new Map<string, CacheEntry<boolean>>();
const variantOwnershipCache = new Map<string, CacheEntry<VariantOwnershipRow | null>>();
const productOwnershipInFlight = new Map<string, Promise<boolean>>();
const variantOwnershipInFlight = new Map<string, Promise<VariantOwnershipRow | null>>();

function unauthorizedResponse() {
  return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
}

function internalServerErrorResponse() {
  return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
}

function parsePositiveInt(input: string | null, fallback: number): number {
  if (!input) {
    return fallback;
  }
  const value = Number.parseInt(input, 10);
  if (Number.isNaN(value) || value <= 0) {
    return fallback;
  }
  return value;
}

function parseNonNegativeInt(input: string | number | undefined, fallback: number): number {
  if (input === undefined || input === null) {
    return fallback;
  }
  const value = typeof input === 'number' ? input : Number.parseInt(input, 10);
  if (Number.isNaN(value) || value < 0) {
    return fallback;
  }
  return value;
}

function parseNumber(input: string | number | undefined, fallback: number): number {
  if (input === undefined || input === null) {
    return fallback;
  }
  const value = typeof input === 'number' ? input : Number.parseFloat(input);
  if (Number.isNaN(value)) {
    return fallback;
  }
  return value;
}

function parseSearch(input: string | null): string {
  if (!input) {
    return '';
  }
  return input.trim();
}

function parseQueryParams(request: NextRequest): ParsedQueryParams {
  const searchParams = request.nextUrl.searchParams;
  const page = parsePositiveInt(searchParams.get('page'), 1);
  const limit = parsePositiveInt(searchParams.get('limit'), 10);
  const productId = searchParams.get('product_id');
  const storeId = searchParams.get('store_id');
  const search = parseSearch(searchParams.get('search'));
  const skipCache = searchParams.has('_t');
  const offset = (page - 1) * limit;

  return {
    page,
    limit,
    productId,
    storeId,
    search,
    skipCache,
    offset,
  };
}

function getCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = cache.get(key);
  if (!hit) {
    return null;
  }

  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return hit.value;
}

function setCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

async function getAuthenticatedUser(): Promise<AuthUser | null> {
  const supabase = await createRouteHandlerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return { id: user.id };
}

function variantsListCacheKey(userId: string, params: ParsedQueryParams): string {
  return `${VARIANTS_CACHE_PREFIX}:${userId}:${params.page}:${params.limit}:${params.storeId || 'all'}:${params.productId || 'all'}:${params.search}`;
}

function variantsStatsCacheKey(userId: string): string {
  return `${VARIANT_STATS_CACHE_PREFIX}:${userId}`;
}

async function getVariantStatsCached(userId: string): Promise<VariantStatsData> {
  const cacheKey = variantsStatsCacheKey(userId);
  return serverCache.getOrSet(
    cacheKey,
    async () => {
      const supabaseAdmin = createServiceRoleSupabase();

      const { data: allUserVariants, error: variantsError } = await supabaseAdmin
        .from('product_variants')
        .select('id, is_active, products!inner(stores!inner(user_id))')
        .eq('products.stores.user_id', userId);

      if (variantsError) {
        throw variantsError;
      }

      const typedVariants = (allUserVariants || []) as VariantRow[];
      const allVariantIds = typedVariants.map((variant) => variant.id);
      const stockCounts: Record<string, number> = {};
      const soldCounts: Record<string, number> = {};

      if (allVariantIds.length > 0) {
        const { data: allAccountsData, error: accountsError } = await supabaseAdmin
          .from('product_accounts')
          .select('variant_id, status')
          .in('variant_id', allVariantIds)
          .in('status', ['available', 'used']);

        if (accountsError) {
          throw accountsError;
        }

        ((allAccountsData || []) as VariantAccountRow[]).forEach((item) => {
          if (item.status === 'available') {
            stockCounts[item.variant_id] = (stockCounts[item.variant_id] || 0) + 1;
          } else if (item.status === 'used') {
            soldCounts[item.variant_id] = (soldCounts[item.variant_id] || 0) + 1;
          }
        });
      }

      const totalStock = Object.values(stockCounts).reduce((sum, value) => sum + value, 0);
      const totalSold = Object.values(soldCounts).reduce((sum, value) => sum + value, 0);
      const activeVariants = typedVariants.filter((variant) => Boolean(variant.is_active)).length;

      return {
        stockCounts,
        soldCounts,
        totalStock,
        totalSold,
        activeVariants,
      };
    },
    { ttl: CACHE_TTL.VARIANTS }
  );
}

async function verifyProductOwnership(productId: string, userId: string): Promise<boolean> {
  const cacheKey = `${userId}:${productId}`;
  const cached = getCacheValue(productOwnershipCache, cacheKey);
  if (cached !== null) {
    return cached;
  }

  const existingRequest = productOwnershipInFlight.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async () => {
    const supabaseAdmin = createServiceRoleSupabase();
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('id, stores!inner(user_id)')
      .eq('id', productId)
      .eq('stores.user_id', userId)
      .single();

    const ownsProduct = !error && Boolean(data);
    setCacheValue(productOwnershipCache, cacheKey, ownsProduct, OWNERSHIP_CACHE_TTL_MS);
    return ownsProduct;
  })();

  productOwnershipInFlight.set(cacheKey, request);

  try {
    return await request;
  } finally {
    productOwnershipInFlight.delete(cacheKey);
  }
}

async function getOwnedVariant(variantId: string, userId: string): Promise<VariantOwnershipRow | null> {
  const cacheKey = `${userId}:${variantId}`;
  const cached = getCacheValue(variantOwnershipCache, cacheKey);
  if (cached !== null) {
    return cached;
  }

  const existingRequest = variantOwnershipInFlight.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async () => {
    const supabaseAdmin = createServiceRoleSupabase();
    const { data, error } = await supabaseAdmin
      .from('product_variants')
      .select('id, metadata, products!inner(stores!inner(user_id))')
      .eq('id', variantId)
      .eq('products.stores.user_id', userId)
      .single();

    if (error || !data) {
      setCacheValue(variantOwnershipCache, cacheKey, null, OWNERSHIP_CACHE_TTL_MS);
      return null;
    }

    const variant: VariantOwnershipRow = {
      id: data.id,
      metadata: (data.metadata || null) as Record<string, unknown> | null,
    };
    setCacheValue(variantOwnershipCache, cacheKey, variant, OWNERSHIP_CACHE_TTL_MS);
    return variant;
  })();

  variantOwnershipInFlight.set(cacheKey, request);

  try {
    return await request;
  } finally {
    variantOwnershipInFlight.delete(cacheKey);
  }
}

async function invalidateVariantCaches(userId: string): Promise<void> {
  await serverCache.deletePattern(`${VARIANTS_CACHE_PREFIX}:${userId}:*`);
  await serverCache.delete(variantsStatsCacheKey(userId));
  CacheInvalidation.invalidateProductsList().catch(() => {});
  CacheInvalidation.invalidateStockSummary(userId).catch(() => {});
}

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

async function parseJsonBody<T>(request: NextRequest): Promise<T> {
  return (await request.json()) as T;
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return unauthorizedResponse();
    }

    const params = parseQueryParams(request);
    const cacheKey = variantsListCacheKey(user.id, params);

    logger.dev('[VariantsAPI] Fetching variants:', {
      userId: user.id,
      page: params.page,
      limit: params.limit,
      storeId: params.storeId,
      productId: params.productId,
      search: params.search,
      skipCache: params.skipCache,
    });

    const fetchData = async () => {
      const supabaseAdmin = createServiceRoleSupabase();

      let query = supabaseAdmin
        .from('product_variants')
        .select(
          `
            *,
            products!inner(id, name, store_id, stores!inner(user_id))
          `,
          { count: 'exact' }
        )
        .eq('products.stores.user_id', user.id);

      if (params.storeId && params.storeId !== 'all') {
        query = query.eq('products.store_id', params.storeId);
      }

      if (params.productId && params.productId !== 'all') {
        query = query.eq('product_id', params.productId);
      }

      if (params.search) {
        query = query.ilike('name', `%${params.search}%`);
      }

      const { data, count, error } = await query
        .order('created_at', { ascending: false })
        .range(params.offset, params.offset + params.limit - 1);

      if (error) {
        logger.error('[VariantsAPI] Error fetching variants:', error);
        throw error;
      }

      logger.dev('[VariantsAPI] Found variants:', data?.length || 0, 'total:', count);

      const stats = await getVariantStatsCached(user.id);

      const variantsWithStock = (data || []).map((variant) => ({
        ...variant,
        stock_quantity: stats.stockCounts[variant.id] || 0,
        sold_count: stats.soldCounts[variant.id] || 0,
      }));

      return {
        success: true,
        data: variantsWithStock,
        stats: {
          totalVariants: count || 0,
          totalStock: stats.totalStock,
          totalSold: stats.totalSold,
          activeVariants: stats.activeVariants,
        },
        pagination: {
          page: params.page,
          limit: params.limit,
          total: count || 0,
          totalPages: Math.ceil((count || 0) / params.limit),
        },
      };
    };

    const result = params.skipCache
      ? await fetchData()
      : await serverCache.getOrSet(cacheKey, fetchData, { ttl: CACHE_TTL.VARIANTS });

    if (params.skipCache) {
      logger.dev('[VariantsAPI] Skipping cache (force refresh)');
    }

    return NextResponse.json(result);
  } catch (error) {
    logger.error('[VariantsAPI] Error:', error);
    return internalServerErrorResponse();
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return unauthorizedResponse();
    }

    const body = await parseJsonBody<VariantCreateBody>(request);
    const { product_id, name, description, price, sort_order, min_order, is_active, bulk_pricing, telegram_note } = body;

    if (!product_id || !name || price === undefined) {
      return NextResponse.json(
        {
          success: false,
          error: 'product_id, name, and price are required',
        },
        { status: 400 }
      );
    }

    const ownsProduct = await verifyProductOwnership(product_id, user.id);
    if (!ownsProduct) {
      return NextResponse.json({ success: false, error: 'Product not found or access denied' }, { status: 404 });
    }

    const supabaseAdmin = createServiceRoleSupabase();
    const metadata = telegram_note ? { telegram_note } : {};

    const { data: variant, error: createError } = await supabaseAdmin
      .from('product_variants')
      .insert({
        product_id,
        name,
        description: description || null,
        price: parseNumber(price, 0),
        sort_order: parseNonNegativeInt(sort_order, 0),
        min_order: parsePositiveInt(min_order?.toString() || null, 1),
        is_active: is_active !== false,
        stock_quantity: 0,
        bulk_pricing: bulk_pricing && bulk_pricing.length > 0 ? bulk_pricing : null,
        metadata
      })
      .select()
      .single();

    if (createError) {
      logger.error('[VariantsAPI] Error creating variant:', createError);
      return NextResponse.json({ success: false, error: 'Failed to create variant' }, { status: 500 });
    }

    await invalidateVariantCaches(user.id);
    productOwnershipCache.delete(`${user.id}:${product_id}`);

    logger.dev('[VariantsAPI] Variant created:', variant.id);

    return NextResponse.json(
      {
        success: true,
        data: variant,
      },
      { status: 201 }
    );
  } catch (error) {
    logger.error('[VariantsAPI] Error:', error);
    return internalServerErrorResponse();
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return unauthorizedResponse();
    }

    const body = await parseJsonBody<VariantUpdateBody>(request);
    const { id, name, description, price, sort_order, min_order, is_active, bulk_pricing, telegram_note } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Variant id is required' }, { status: 400 });
    }

    const variant = await getOwnedVariant(id, user.id);
    if (!variant) {
      return NextResponse.json({ success: false, error: 'Variant not found or access denied' }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (price !== undefined) updateData.price = parseNumber(price, 0);
    if (sort_order !== undefined) updateData.sort_order = parseNonNegativeInt(sort_order, 0);
    if (min_order !== undefined) updateData.min_order = parsePositiveInt(min_order.toString(), 1);
    if (is_active !== undefined) updateData.is_active = is_active;
    if (bulk_pricing !== undefined) {
      updateData.bulk_pricing = bulk_pricing && bulk_pricing.length > 0 ? bulk_pricing : null;
    }

    if (telegram_note !== undefined) {
      const existingMetadata = toRecord(variant.metadata);
      updateData.metadata = { ...existingMetadata, telegram_note: telegram_note || null };
    }

    const supabaseAdmin = createServiceRoleSupabase();
    const { data: updated, error: updateError } = await supabaseAdmin.from('product_variants').update(updateData).eq('id', id).select().single();

    if (updateError) {
      logger.error('[VariantsAPI] Error updating variant:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to update variant' }, { status: 500 });
    }

    await invalidateVariantCaches(user.id);
    variantOwnershipCache.delete(`${user.id}:${id}`);

    logger.dev('[VariantsAPI] Variant updated:', id);

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (error) {
    logger.error('[VariantsAPI] Error:', error);
    return internalServerErrorResponse();
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return unauthorizedResponse();
    }

    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Variant id is required' }, { status: 400 });
    }

    const variant = await getOwnedVariant(id, user.id);
    if (!variant) {
      return NextResponse.json({ success: false, error: 'Variant not found or access denied' }, { status: 404 });
    }

    const supabaseAdmin = createServiceRoleSupabase();
    const { error: deleteError } = await supabaseAdmin.from('product_variants').delete().eq('id', id);

    if (deleteError) {
      logger.error('[VariantsAPI] Error deleting variant:', deleteError);
      return NextResponse.json({ success: false, error: 'Failed to delete variant' }, { status: 500 });
    }

    await invalidateVariantCaches(user.id);
    variantOwnershipCache.delete(`${user.id}:${id}`);

    logger.dev('[VariantsAPI] Variant deleted:', id);

    return NextResponse.json({
      success: true,
      data: { message: 'Variant deleted successfully' },
    });
  } catch (error) {
    logger.error('[VariantsAPI] Error:', error);
    return internalServerErrorResponse();
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return unauthorizedResponse();
    }

    const body = await parseJsonBody<VariantToggleBody>(request);
    const { id, is_active } = body;

    if (!id || is_active === undefined) {
      return NextResponse.json({ success: false, error: 'id and is_active are required' }, { status: 400 });
    }

    const variant = await getOwnedVariant(id, user.id);
    if (!variant) {
      return NextResponse.json({ success: false, error: 'Variant not found or access denied' }, { status: 404 });
    }

    const supabaseAdmin = createServiceRoleSupabase();
    const { error: updateError } = await supabaseAdmin.from('product_variants').update({ is_active, updated_at: new Date().toISOString() }).eq('id', id);

    if (updateError) {
      logger.error('[VariantsAPI] Error toggling status:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to update status' }, { status: 500 });
    }

    await invalidateVariantCaches(user.id);
    variantOwnershipCache.delete(`${user.id}:${id}`);

    logger.dev('[VariantsAPI] Variant status toggled:', id, is_active);

    return NextResponse.json({
      success: true,
      data: { message: `Variant ${is_active ? 'activated' : 'deactivated'} successfully` },
    });
  } catch (error) {
    logger.error('[VariantsAPI] Error:', error);
    return internalServerErrorResponse();
  }
}
