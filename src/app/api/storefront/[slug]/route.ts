import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type StoreRow = {
  id: string;
  name: string | null;
  description: string | null;
  logo_url: string | null;
  banner_url: string | null;
  status: string | null;
};

type BotRow = {
  id: string;
  name: string | null;
  username: string | null;
  description: string | null;
  slug: string | null;
  status: string | null;
  stores: StoreRow[] | StoreRow | null;
};

type ProductVariantRow = {
  id: string;
  name: string | null;
  description: string | null;
  price: number | string | null;
  stock_quantity: number | null;
  is_active: boolean | null;
  sort_order: number | null;
};

type ProductRow = {
  id: string;
  name: string | null;
  description: string | null;
  price: number | string | null;
  stock: number | null;
  category: string | null;
  image_url: string | null;
  status: string | null;
  product_type: string | null;
  available_accounts: number | null;
  product_variants: ProductVariantRow[] | null;
};

type StorefrontResponse = {
  success: true;
  bot: {
    id: string;
    name: string | null;
    username: string | null;
    description: string | null;
    slug: string | null;
    telegram_link: string;
  };
  store: {
    id: string;
    name: string | null;
    description: string | null;
    logo_url: string | null;
    banner_url: string | null;
  };
  products: Array<{
    id: string;
    name: string | null;
    description: string | null;
    price: number;
    stock: number;
    category: string | null;
    image_url: string | null;
    product_type: string | null;
    has_variants: boolean;
    sales_count: number;
    variants: Array<{
      id: string;
      name: string | null;
      description: string | null;
      price: number;
      stock: number;
    }>;
  }>;
  total_products: number;
};

const CACHE_TTL_MS = 30_000;
const storefrontCache = new Map<string, CacheEntry<StorefrontResponse>>();
const inFlight = new Map<string, Promise<StorefrontResponse>>();

const getCached = (key: string): StorefrontResponse | null => {
  const entry = storefrontCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      storefrontCache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = (key: string, data: StorefrontResponse): void => {
  storefrontCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
};

const withInFlight = async (key: string, loader: () => Promise<StorefrontResponse>): Promise<StorefrontResponse> => {
  const current = inFlight.get(key);
  if (current) {
    return current;
  }

  const pending = loader().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending);
  return pending;
};

const toNumber = (value: number | string | null | undefined): number => {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getStore = (stores: BotRow['stores']): StoreRow | null => {
  if (Array.isArray(stores)) {
    return stores[0] || null;
  }
  return stores || null;
};

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;

    if (!slug) {
      return NextResponse.json({ success: false, error: 'Bot slug is required' }, { status: 400 });
    }

    const normalizedSlug = slug.toLowerCase();
    const cacheKey = `storefront:${normalizedSlug}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return NextResponse.json(cached);
    }

    const payload = await withInFlight(cacheKey, async () => {
      const preCached = getCached(cacheKey);
      if (preCached) {
        return preCached;
      }

      const supabase = createServiceRoleSupabase();

      const { data: bot, error: botError } = await supabase
        .from('bots')
        .select('id, name, username, description, slug, status, stores(id, name, description, logo_url, banner_url, status)')
        .eq('slug', normalizedSlug)
        .single();

      const typedBot = bot as BotRow | null;

      if (botError || !typedBot) {
        logger.error(`[Storefront API] Bot not found for slug: "${slug}"`, botError);
        throw new Error('STORE_NOT_FOUND');
      }

      if (typedBot.status !== 'active') {
        throw new Error('STORE_INACTIVE');
      }

      const store = getStore(typedBot.stores);
      if (!store) {
        throw new Error('STORE_CONFIG_NOT_FOUND');
      }

      const { data: products, error: productsError } = await supabase
        .from('products')
        .select('id, name, description, price, stock, category, image_url, status, product_type, available_accounts, product_variants(id, name, description, price, stock_quantity, is_active, sort_order)')
        .eq('store_id', store.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      if (productsError) {
        logger.error('Failed to fetch products:', productsError);
      }

      const typedProducts = (products || []) as ProductRow[];
      const productIds = typedProducts.map(p => p.id);
      const salesData: Record<string, number> = {};
      const digitalStockData: Record<string, number> = {};
      const digitalStockByVariant: Record<string, number> = {};

      if (productIds.length > 0) {
        const { data: salesCount } = await supabase
          .from('product_accounts')
          .select('product_id')
          .in('product_id', productIds)
          .eq('status', 'used');

        salesCount?.forEach(sale => {
          const productId = (sale as { product_id?: string }).product_id;
          if (productId) {
            salesData[productId] = (salesData[productId] || 0) + 1;
          }
        });

        const { data: availableStockData } = await supabase
          .from('product_accounts')
          .select('product_id')
          .in('product_id', productIds)
          .eq('status', 'available');

        availableStockData?.forEach(account => {
          const productId = (account as { product_id?: string }).product_id;
          if (productId) {
            digitalStockData[productId] = (digitalStockData[productId] || 0) + 1;
          }
        });

        const { data: variantStockData } = await supabase
          .from('product_accounts')
          .select('variant_id')
          .in('product_id', productIds)
          .eq('status', 'available')
          .not('variant_id', 'is', null);

        variantStockData?.forEach(account => {
          const variantId = (account as { variant_id?: string }).variant_id;
          if (variantId) {
            digitalStockByVariant[variantId] = (digitalStockByVariant[variantId] || 0) + 1;
          }
        });
      }

      const formattedProducts = typedProducts.map(product => {
        const variants = (product.product_variants || [])
          .filter(v => v.is_active)
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

        let totalStock = 0;

        if (product.product_type === 'digital' && variants.length > 0) {
          totalStock = variants.reduce((sum, variant) => sum + (digitalStockByVariant[variant.id] || 0), 0);
        } else if (product.product_type === 'digital') {
          totalStock = digitalStockData[product.id] || 0;
        } else if (variants.length > 0) {
          totalStock = variants.reduce((sum, variant) => sum + (variant.stock_quantity || 0), 0);
        } else {
          totalStock = product.stock || 0;
        }

        const formattedVariants = variants.map(variant => {
          const variantStock = product.product_type === 'digital' ? digitalStockByVariant[variant.id] || 0 : variant.stock_quantity || 0;

          return {
            id: variant.id,
            name: variant.name,
            description: variant.description,
            price: toNumber(variant.price),
            stock: variantStock,
          };
        });

        return {
          id: product.id,
          name: product.name,
          description: product.description,
          price: toNumber(product.price),
          stock: totalStock,
          category: product.category,
          image_url: product.image_url,
          product_type: product.product_type,
          has_variants: variants.length > 0,
          sales_count: salesData[product.id] || 0,
          variants: formattedVariants,
        };
      });

      const sortedProducts = formattedProducts.sort((a, b) => b.sales_count - a.sales_count);

      const response: StorefrontResponse = {
        success: true,
        bot: {
          id: typedBot.id,
          name: typedBot.name,
          username: typedBot.username,
          description: typedBot.description,
          slug: typedBot.slug,
          telegram_link: `https://t.me/${typedBot.username || ''}`,
        },
        store: {
          id: store.id,
          name: store.name,
          description: store.description,
          logo_url: store.logo_url,
          banner_url: store.banner_url,
        },
        products: sortedProducts,
        total_products: sortedProducts.length,
      };

      setCached(cacheKey, response);
      return response;
    });

    return NextResponse.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';

    if (message === 'STORE_NOT_FOUND') {
      return NextResponse.json(
        {
          success: false,
          error: 'Store not found',
        },
        { status: 404 },
      );
    }

    if (message === 'STORE_INACTIVE') {
      return NextResponse.json(
        {
          success: false,
          error: 'Store is currently inactive',
        },
        { status: 403 },
      );
    }

    if (message === 'STORE_CONFIG_NOT_FOUND') {
      return NextResponse.json(
        {
          success: false,
          error: 'Store configuration not found',
        },
        { status: 404 },
      );
    }

    logger.error('Get storefront error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
