import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { cookies } from 'next/headers';
import { getStockDisplayInfo } from '@/lib/stock';

type JsonMap = Record<string, unknown>;
type ProductType = 'physical' | 'digital';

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

const toProductType = (value: unknown): ProductType => {
  return value === 'physical' ? 'physical' : 'digital';
};

const getVariantListKey = (productId: string, mode: 'bot' | 'dashboard', userId?: string) => {
  return mode === 'bot' ? `variants:bot:${productId}` : `variants:dashboard:${productId}:${userId || 'anon'}`;
};

const getProductKey = (productId: string, mode: 'bot' | 'dashboard', userId?: string) => {
  return mode === 'bot' ? `product:bot:${productId}` : `product:dashboard:${productId}:${userId || 'anon'}`;
};

export const invalidateVariantCaches = (productId: string): void => {
  for (const key of cache.keys()) {
    if (key.includes(`:${productId}`)) {
      cache.delete(key);
    }
  }
};

const loadVariantsWithStock = async (
  stockClient: unknown,
  fetchVariants: () => Promise<Array<JsonMap>>,
  productId: string,
  productType: ProductType,
  mode: 'bot' | 'dashboard',
  userId?: string,
  forceRefresh = false
) => {
  const key = getVariantListKey(productId, mode, userId);

  if (!forceRefresh) {
    const cached = getCached<Array<JsonMap>>(key);
    if (cached) {
      return cached;
    }
  }

  return withInFlight(key, async () => {
    if (!forceRefresh) {
      const existing = getCached<Array<JsonMap>>(key);
      if (existing) {
        return existing;
      }
    }

    const variants = await fetchVariants();

    const enriched = await Promise.all(
      ((variants || []) as Array<JsonMap>).map(async variant => {
        const variantId = toStringValue(variant.id);
        try {
          const stockInfo = await getStockDisplayInfo(stockClient, {
            productId,
            variantId,
            productType
          });

          return {
            ...variant,
            stock_quantity: stockInfo.total,
            stock_display: stockInfo.display,
            is_available: stockInfo.isAvailable
          };
        } catch (error) {
          logger.error('[VariantsAPI] Stock calculation error:', variantId, error);
          return variant;
        }
      })
    );

    setCached(key, enriched);
    return enriched;
  });
};

const getActiveProductForBot = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
  forceRefresh = false
) => {
  const key = getProductKey(productId, 'bot');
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
      .from('products')
      .select('id, name, status, product_type')
      .eq('id', productId)
      .eq('status', 'active')
      .single();

    const result = !error && data ? (data as JsonMap) : null;
    setCached(key, result);
    return result;
  });
};

const getOwnedProductForUser = async (
  supabase: ReturnType<typeof createRouteHandlerClient>,
  productId: string,
  userId: string,
  forceRefresh = false
) => {
  const key = getProductKey(productId, 'dashboard', userId);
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
      .from('products')
      .select('id, store_id, product_type, stores!inner(user_id)')
      .eq('id', productId)
      .eq('stores.user_id', userId)
      .single();

    const result = !error && data ? (data as JsonMap) : null;
    setCached(key, result);
    return result;
  });
};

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

export async function GET(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const { productId } = await params;
    const url = new URL(request.url);
    const botAccess = url.searchParams.get('bot_access') === 'true';
    const forceRefresh = url.searchParams.get('refresh') === 'true';

    if (botAccess) {
      const supabase = createServiceRoleSupabase();
      const product = await getActiveProductForBot(supabase, productId, forceRefresh);

      if (!product) {
        return NextResponse.json(
          {
            success: false,
            error: 'Product not found or inactive'
          },
          { status: 404 }
        );
      }

      const productType = toProductType(product.product_type);

      const variantsWithAccurateStock = await loadVariantsWithStock(
        supabase,
        async () => {
          const { data, error } = await supabase
            .from('product_variants')
            .select('*')
            .eq('product_id', productId)
            .eq('is_active', true)
            .order('sort_order', { ascending: true });

          if (error) {
            throw error;
          }

          return (data || []) as Array<JsonMap>;
        },
        productId,
        productType,
        'bot',
        undefined,
        forceRefresh
      );

      return NextResponse.json({
        success: true,
        data: variantsWithAccurateStock || []
      });
    }

    const supabase = createRouteHandlerClient({ cookies });
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const product = await getOwnedProductForUser(supabase, productId, user.id, forceRefresh);
    if (!product) {
      return NextResponse.json({ success: false, error: 'Product not found or access denied' }, { status: 404 });
    }

    const productType = toProductType(product.product_type);

    const variantsWithAccurateStock = await loadVariantsWithStock(
      supabase,
      async () => {
        const { data, error } = await supabase
          .from('product_variants')
          .select('*')
          .eq('product_id', productId)
          .order('sort_order', { ascending: true });

        if (error) {
          throw error;
        }

        return (data || []) as Array<JsonMap>;
      },
      productId,
      productType,
      'dashboard',
      user.id,
      forceRefresh
    );

    return NextResponse.json({
      success: true,
      data: variantsWithAccurateStock || []
    });
  } catch (error) {
    logger.error('Error in GET /api/products/[productId]/variants:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const { productId } = await params;
    const body = toObject(await request.json());
    const input = parseVariantInput(body);
    const botAccess = body.bot_access === true;

    if (!input.name || !Number.isFinite(input.price)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Name and price are required'
        },
        { status: 400 }
      );
    }

    if (botAccess) {
      const supabase = createServiceRoleSupabase();
      const product = await getActiveProductForBot(supabase, productId, true);

      if (!product) {
        return NextResponse.json(
          {
            success: false,
            error: 'Product not found or inactive'
          },
          { status: 404 }
        );
      }

      const { data: variant, error: createError } = await supabase
        .from('product_variants')
        .insert({
          product_id: productId,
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
        .select()
        .single();

      if (createError || !variant) {
        logger.error('[VariantsAPI] Error creating variant:', createError);
        return NextResponse.json(
          {
            success: false,
            error: 'Failed to create variant'
          },
          { status: 500 }
        );
      }

      invalidateVariantCaches(productId);
      return NextResponse.json(
        {
          success: true,
          variant
        },
        { status: 201 }
      );
    }

    const supabase = createRouteHandlerClient({ cookies });
    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const product = await getOwnedProductForUser(supabase, productId, user.id, true);
    if (!product) {
      return NextResponse.json({ success: false, error: 'Product not found or access denied' }, { status: 404 });
    }

    const { data: variant, error: createError } = await supabase
      .from('product_variants')
      .insert({
        product_id: productId,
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
      .select()
      .single();

    if (createError || !variant) {
      logger.error('Error creating variant:', createError);
      return NextResponse.json({ success: false, error: 'Failed to create variant' }, { status: 500 });
    }

    invalidateVariantCaches(productId);
    return NextResponse.json({ success: true, data: variant }, { status: 201 });
  } catch (error) {
    logger.error('Error in POST /api/products/[productId]/variants:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
