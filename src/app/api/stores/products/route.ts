import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { serverCache } from '@/lib/server-cache';
import { CACHE_TTL } from '@/lib/cache-keys';
import { withErrorHandler, errorResponse, paginatedResponse } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ProductStoreRow = {
  id: string;
  name: string;
  logo_url: string | null;
  bot_id: string;
  status: string;
};

type ProductRow = {
  id: string;
  name: string;
  description: string | null;
  price: number | string;
  image_url: string | null;
  category: string | null;
  stock: number | null;
  product_type: string | null;
  created_at: string;
  store_id: string;
  stores: ProductStoreRow | ProductStoreRow[] | null;
};

type BotRow = {
  id: string;
  slug: string;
};

type DeliveredOrderItemRow = {
  product_id: string;
  quantity: number | null;
};

type CategoryRow = {
  category: string | null;
};

type MarketplaceProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  category: string | null;
  sold_count: number;
  product_type: string | null;
  created_at: string;
  store: {
    id: string | undefined;
    name: string | undefined;
    logo_url: string | null | undefined;
    slug: string | null;
  };
};

type CachedProductsData = {
  products: MarketplaceProduct[];
  timestamp: number;
};

type CachedCategoriesData = {
  categories: { name: string; count: number }[];
  timestamp: number;
};

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) {
    return null;
  }
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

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

function toNumber(value: number | string | null | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function buildProductsCacheKey(category: string, sort: string, search: string): string {
  return `products:list:${category || 'all'}:${sort}:${search || 'all'}`;
}

function buildSortedProducts(products: ProductRow[], botSlugs: Record<string, string>, soldCounts: Record<string, number>): MarketplaceProduct[] {
  return products
    .map((product) => {
      const store = firstRelation(product.stores);
      return {
        id: product.id,
        name: product.name,
        description: product.description,
        price: toNumber(product.price),
        image_url: product.image_url,
        category: product.category,
        sold_count: soldCounts[product.id] || 0,
        product_type: product.product_type,
        created_at: product.created_at,
        store: {
          id: store?.id,
          name: store?.name,
          logo_url: store?.logo_url,
          slug: store?.bot_id ? (botSlugs[store.bot_id] ?? null) : null
        }
      };
    })
    .filter((item) => Boolean(item.store.slug));
}

function sortBySoldAndNewest(products: MarketplaceProduct[]): void {
  products.sort((a, b) => {
    const soldDiff = b.sold_count - a.sold_count;
    if (soldDiff !== 0) {
      return soldDiff;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const page = parsePositiveInt(searchParams.get('page'), 1);
  const limit = parsePositiveInt(searchParams.get('limit'), 12);
  const category = (searchParams.get('category') || '').trim();
  const sort = (searchParams.get('sort') || 'sold').trim();
  const search = (searchParams.get('search') || '').trim();

  const supabase = createServiceRoleSupabase();
  const productsCacheKey = buildProductsCacheKey(category, sort, search);
  const categoriesCacheKey = 'products:categories';
  const needsJsSort = sort === 'sold';

  let transformedProducts: MarketplaceProduct[] = [];

  const cachedProducts = await serverCache.get<CachedProductsData>(productsCacheKey);

  if (cachedProducts?.products) {
    transformedProducts = cachedProducts.products;
    if (process.env.NODE_ENV === 'development') {
      logger.dev('[API] Products from cache:', transformedProducts.length);
    }
  } else {
    if (process.env.NODE_ENV === 'development') {
      logger.dev('[API] Products cache miss, fetching from DB');
    }

    let query = supabase
      .from('products')
      .select(
        `
          id,
          name,
          description,
          price,
          image_url,
          category,
          stock,
          product_type,
          created_at,
          store_id,
          stores!inner (
            id,
            name,
            logo_url,
            bot_id,
            status
          )
        `,
        { count: 'exact' }
      )
      .eq('status', 'active')
      .eq('stores.status', 'active');

    if (category) {
      query = query.eq('category', category);
    }

    if (search) {
      query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
    }

    if (!needsJsSort) {
      switch (sort) {
        case 'newest':
          query = query.order('created_at', { ascending: false });
          break;
        case 'price_low':
          query = query.order('price', { ascending: true });
          break;
        case 'price_high':
          query = query.order('price', { ascending: false });
          break;
        default:
          query = query.order('created_at', { ascending: false });
      }
    }

    const { data: productsData, error } = await query;

    if (error) {
      logger.error(' [API] Error fetching products:', error);
      return errorResponse('Failed to fetch products', 500);
    }

    const products = (productsData ?? []) as ProductRow[];

    const botIds = [
      ...new Set(
        products
          .map((product) => firstRelation(product.stores)?.bot_id)
          .filter((id): id is string => Boolean(id))
      )
    ];

    let botSlugs: Record<string, string> = {};

    if (botIds.length > 0) {
      const { data: botsData } = await supabase.from('bots').select('id, slug').in('id', botIds).eq('status', 'active');
      const bots = (botsData ?? []) as BotRow[];
      botSlugs = bots.reduce<Record<string, string>>((acc, bot) => {
        acc[bot.id] = bot.slug;
        return acc;
      }, {});
    }

    const productIds = products.map((product) => product.id);
    const soldCounts: Record<string, number> = {};

    if (productIds.length > 0) {
      const { data: orderItemsData } = await supabase
        .from('order_items')
        .select('product_id, quantity, orders!inner(status)')
        .in('product_id', productIds)
        .eq('orders.status', 'delivered');

      const orderItems = (orderItemsData ?? []) as DeliveredOrderItemRow[];
      for (const item of orderItems) {
        const qty = item.quantity || 1;
        soldCounts[item.product_id] = (soldCounts[item.product_id] || 0) + qty;
      }
    }

    transformedProducts = buildSortedProducts(products, botSlugs, soldCounts);

    if (needsJsSort) {
      sortBySoldAndNewest(transformedProducts);
    }

    serverCache
      .set(productsCacheKey, { products: transformedProducts, timestamp: Date.now() }, { ttl: CACHE_TTL.PRODUCTS_LIST })
      .catch(() => {});

    if (process.env.NODE_ENV === 'development') {
      logger.dev('[API] Cached', transformedProducts.length, 'products');
    }
  }

  const totalCount = transformedProducts.length;
  const offset = (page - 1) * limit;
  const paginatedProducts = transformedProducts.slice(offset, offset + limit);

  let categories: { name: string; count: number }[] = [];
  const cachedCategories = await serverCache.get<CachedCategoriesData>(categoriesCacheKey);

  if (cachedCategories?.categories) {
    categories = cachedCategories.categories;
  } else {
    const { data: categoryData } = await supabase
      .from('products')
      .select('category')
      .eq('status', 'active')
      .not('category', 'is', null)
      .not('category', 'eq', '');

    const rows = (categoryData ?? []) as CategoryRow[];
    const categoryCounts: Record<string, number> = {};

    for (const row of rows) {
      if (row.category) {
        categoryCounts[row.category] = (categoryCounts[row.category] || 0) + 1;
      }
    }

    categories = Object.entries(categoryCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    serverCache
      .set(categoriesCacheKey, { categories, timestamp: Date.now() }, { ttl: CACHE_TTL.CATEGORIES })
      .catch(() => {});
  }

  const response = paginatedResponse(paginatedProducts, { total: totalCount, limit, offset }, 'data');
  const responseData = await response.json();
  return NextResponse.json({ ...responseData, categories });
});
