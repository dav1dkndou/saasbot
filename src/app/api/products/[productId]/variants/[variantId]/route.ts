import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { logger } from '@/lib/logger';
import { invalidateVariantCaches } from '../route';

type JsonMap = Record<string, unknown>;

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type VariantInput = {
  name: string;
  description: string;
  price: number;
  stock_quantity: number;
  is_active: boolean;
  sort_order: number;
  bulk_pricing: unknown;
  min_order: number;
  metadata: JsonMap;
};

const CACHE_TTL_MS = 15_000;
const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

const getCached = <T,>(key: string): T | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCached = <T,>(key: string, data: T): void => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS
  });
};

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlight.get(key);
  if (current) {
    return current as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending as Promise<unknown>);
  return pending;
};

const toObject = (value: unknown): JsonMap => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonMap;
};

const toNumber = (value: unknown, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const toStringValue = (value: unknown): string => {
  return typeof value === 'string' ? value : '';
};

const getVariantKey = (productId: string, variantId: string, userId: string) => `variant:${productId}:${variantId}:${userId}`;

const parseVariantInput = (body: JsonMap): VariantInput => {
  return {
    name: toStringValue(body.name),
    description: toStringValue(body.description),
    price: toNumber(body.price, NaN),
    stock_quantity: Math.max(0, toNumber(body.stock_quantity, 0)),
    is_active: body.is_active !== false,
    sort_order: toNumber(body.sort_order, 0),
    bulk_pricing: body.bulk_pricing || null,
    min_order: Math.max(1, toNumber(body.min_order, 1)),
    metadata: toObject(body.metadata)
  };
};

const getVariantWithOwnership = async (
  supabase: ReturnType<typeof createRouteHandlerClient>,
  productId: string,
  variantId: string,
  userId: string,
  forceRefresh = false
) => {
  const key = getVariantKey(productId, variantId, userId);
  if (!forceRefresh) {
    const cached = getCached<JsonMap | null>(key);
    if (cached) {
      return cached;
    }
  }

  return withInFlight(key, async () => {
    if (!forceRefresh) {
      const existing = getCached<JsonMap | null>(key);
      if (existing) {
        return existing;
      }
    }

    const { data, error } = await supabase
      .from('product_variants')
      .select('*, products!inner(id, store_id, stores!inner(user_id))')
      .eq('id', variantId)
      .eq('product_id', productId)
      .eq('products.stores.user_id', userId)
      .single();

    const result = !error && data ? (data as JsonMap) : null;
    setCached(key, result);
    return result;
  });
};

const invalidateLocalVariantCache = (productId: string, variantId: string): void => {
  for (const key of cache.keys()) {
    if (key.includes(`:${productId}:${variantId}:`) || key.includes(`:${productId}`)) {
      cache.delete(key);
    }
  }
};

const invalidateAllVariantCaches = (productId: string, variantId: string): void => {
  invalidateLocalVariantCache(productId, variantId);
  invalidateVariantCaches(productId);
};

export async function GET(_request: NextRequest, { params }: { params: Promise<{ productId: string; variantId: string }> }) {
  try {
    const supabase = createRouteHandlerClient({ cookies });
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { productId, variantId } = await params;
    const variant = await getVariantWithOwnership(supabase, productId, variantId, user.id);

    if (!variant) {
      return NextResponse.json({ success: false, error: 'Variant not found or access denied' }, { status: 404 });
    }

    return NextResponse.json({ variant });
  } catch (error) {
    logger.error('Error in GET /api/products/[productId]/variants/[variantId]:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ productId: string; variantId: string }> }) {
  try {
    const supabase = createRouteHandlerClient({ cookies });
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { productId, variantId } = await params;
    const body = toObject(await request.json());
    const input = parseVariantInput(body);

    if (!input.name || !Number.isFinite(input.price)) {
      return NextResponse.json({ success: false, error: 'Name and price are required' }, { status: 400 });
    }

    const ownedVariant = await getVariantWithOwnership(supabase, productId, variantId, user.id, true);
    if (!ownedVariant) {
      return NextResponse.json({ success: false, error: 'Variant not found or access denied' }, { status: 404 });
    }

    const { data: variant, error: updateError } = await supabase
      .from('product_variants')
      .update({
        name: input.name,
        description: input.description,
        price: input.price,
        stock_quantity: input.stock_quantity,
        is_active: input.is_active,
        sort_order: input.sort_order,
        bulk_pricing: input.bulk_pricing,
        min_order: input.min_order,
        metadata: input.metadata
      })
      .eq('id', variantId)
      .eq('product_id', productId)
      .select('*, products!inner(id, store_id, stores!inner(user_id))')
      .eq('products.stores.user_id', user.id)
      .single();

    if (updateError || !variant) {
      logger.error('Error updating variant:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to update variant or access denied' }, { status: 500 });
    }

    invalidateAllVariantCaches(productId, variantId);

    return NextResponse.json({ variant });
  } catch (error) {
    logger.error('Error in PUT /api/products/[productId]/variants/[variantId]:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ productId: string; variantId: string }> }) {
  try {
    const supabase = createRouteHandlerClient({ cookies });
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { productId, variantId } = await params;

    const ownedVariant = await getVariantWithOwnership(supabase, productId, variantId, user.id, true);
    if (!ownedVariant) {
      return NextResponse.json({ success: false, error: 'Variant not found or access denied' }, { status: 404 });
    }

    const { error: deleteError } = await supabase
      .from('product_variants')
      .delete()
      .eq('id', variantId)
      .eq('product_id', productId);

    if (deleteError) {
      logger.error('Error deleting variant:', deleteError);
      return NextResponse.json({ success: false, error: 'Failed to delete variant' }, { status: 500 });
    }

    invalidateAllVariantCaches(productId, variantId);

    return NextResponse.json({ message: 'Variant deleted successfully' });
  } catch (error) {
    logger.error('Error in DELETE /api/products/[productId]/variants/[variantId]:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
