import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonMap = Record<string, unknown>;

type AccountData = {
  username: string;
  password: string;
  additional_info?: string;
};

type ParsedBody = {
  product_id: string;
  accounts: AccountData[];
  bot_token: string;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type BotLookup = {
  id: string;
  user_id: string;
};

type ProductLookup = {
  id: string;
  name: string | null;
  product_type: string | null;
  store_id: string | null;
};

const LOOKUP_CACHE_TTL_MS = 30_000;
const lookupCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

const getCached = <T,>(key: string): T | null => {
  const entry = lookupCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      lookupCache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCached = <T,>(key: string, data: T): void => {
  lookupCache.set(key, {
    data,
    expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS,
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

const toStringValue = (value: unknown): string => {
  return typeof value === 'string' ? value : '';
};

const toAccounts = (value: unknown): AccountData[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map(item => {
    const obj = (item || {}) as JsonMap;
    return {
      username: toStringValue(obj.username),
      password: toStringValue(obj.password),
      additional_info: toStringValue(obj.additional_info) || undefined,
    };
  });
};

const parseBody = (payload: JsonMap): ParsedBody => {
  return {
    product_id: toStringValue(payload.product_id),
    bot_token: toStringValue(payload.bot_token),
    accounts: toAccounts(payload.accounts),
  };
};

const getBotByTokenCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  botToken: string,
): Promise<BotLookup | null> => {
  const key = `bot:${botToken}`;
  const cached = getCached<BotLookup | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached<BotLookup | null>(key);
    if (existing) {
      return existing;
    }

    const { data, error } = await supabase
      .from('bots')
      .select('id, user_id')
      .eq('telegram_token', botToken)
      .single();

    const result = !error && data && data.user_id ? (data as BotLookup) : null;
    setCached(key, result);
    return result;
  });
};

const getProductCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
): Promise<ProductLookup | null> => {
  const key = `product:${productId}`;
  const cached = getCached<ProductLookup | null>(key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached<ProductLookup | null>(key);
    if (existing) {
      return existing;
    }

    const { data, error } = await supabase
      .from('products')
      .select('id, name, product_type, store_id')
      .eq('id', productId)
      .single();

    const result = !error && data ? (data as ProductLookup) : null;
    setCached(key, result);
    return result;
  });
};

const verifyStoreOwnershipCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  storeId: string,
  userId: string,
): Promise<boolean> => {
  const key = `store-ownership:${storeId}:${userId}`;
  const cached = getCached<boolean | null>(key);
  if (cached !== null) {
    return Boolean(cached);
  }

  return withInFlight(key, async () => {
    const existing = getCached<boolean | null>(key);
    if (existing !== null) {
      return Boolean(existing);
    }

    const { data, error } = await supabase
      .from('stores')
      .select('id')
      .eq('id', storeId)
      .eq('user_id', userId)
      .single();

    const isOwner = !error && !!data;
    setCached(key, isOwner);
    return isOwner;
  });
};

export async function POST(request: NextRequest) {
  try {
    const parsed = parseBody((await request.json()) as JsonMap);

    if (!parsed.product_id || !parsed.accounts || !parsed.bot_token) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required parameters',
        },
        { status: 400 },
      );
    }

    if (!Array.isArray(parsed.accounts) || parsed.accounts.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'No accounts provided',
        },
        { status: 400 },
      );
    }

    const supabase = createServiceRoleSupabase();

    const bot = await getBotByTokenCached(supabase, parsed.bot_token);
    if (!bot) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid bot token',
        },
        { status: 401 },
      );
    }

    const product = await getProductCached(supabase, parsed.product_id);
    if (!product) {
      return NextResponse.json(
        {
          success: false,
          error: 'Product not found',
        },
        { status: 404 },
      );
    }

    if (!product.store_id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Access denied to this product',
        },
        { status: 403 },
      );
    }

    const storeOwned = await verifyStoreOwnershipCached(supabase, product.store_id, bot.user_id);
    if (!storeOwned) {
      return NextResponse.json(
        {
          success: false,
          error: 'Access denied to this product',
        },
        { status: 403 },
      );
    }

    if (product.product_type !== 'digital') {
      return NextResponse.json(
        {
          success: false,
          error: 'Bulk upload only supported for digital products',
        },
        { status: 400 },
      );
    }

    const result = {
      success: 0,
      failed: 0,
      duplicates: 0,
      errors: [] as string[],
    };

    for (const account of parsed.accounts) {
      try {
        if (!account.username || !account.password) {
          result.failed++;
          result.errors.push(`Invalid account data: ${account.username || 'missing username'}`);
          continue;
        }

        const { error: insertError } = await supabase
          .from('product_accounts')
          .insert({
            product_id: parsed.product_id,
            username: account.username,
            password: account.password,
            additional_info: account.additional_info,
            status: 'available',
            created_at: new Date().toISOString(),
          });

        if (insertError) {
          result.failed++;
          result.errors.push(`Failed to insert ${account.username}: ${insertError.message}`);
        } else {
          result.success++;
        }
      } catch (error) {
        result.failed++;
        result.errors.push(`Error processing ${account.username}: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    const { count, error: countError } = await supabase
      .from('product_accounts')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', parsed.product_id)
      .eq('status', 'available');

    if (!countError) {
      await supabase
        .from('products')
        .update({
          available_accounts: count || 0,
          updated_at: new Date().toISOString(),
        })
        .eq('id', parsed.product_id);
    }

    return NextResponse.json({
      success: true,
      data: {
        product_name: product.name,
        total_processed: parsed.accounts.length,
        ...result,
      },
    });
  } catch (error) {
    logger.error('Bulk upload accounts error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
      },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      message: 'Bulk Upload Accounts API',
      usage: 'POST with product_id, accounts array, and bot_token',
    },
  });
}
