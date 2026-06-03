import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

type JsonMap = Record<string, unknown>;

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type ProductRow = {
  id: string;
  name: string | null;
  product_type: string | null;
  available_accounts: number | null;
};

type ProductVariantRef = {
  name?: string | null;
};

type AccountRow = {
  id: string;
  email: string;
  password: string;
  status: string;
  created_at: string | null;
  used_at: string | null;
  variant_id: string | null;
  expired_date: string | null;
  product_variants?: ProductVariantRef | ProductVariantRef[] | null;
};

type ImportAccountInput = {
  email?: string;
  password?: string;
  expired_date?: string;
  additional_info?: unknown;
};

type PreviewInvalidDetail = {
  line: number;
  error: string;
};

type PreviewData = {
  valid_accounts: number;
  invalid_accounts: number;
  total_accounts: number;
  invalid_details: PreviewInvalidDetail[];
  sample_accounts: ImportAccountInput[];
};

const CACHE_TTL_MS = 20_000;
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

const productKey = (productId: string) => `product:${productId}`;
const accountsKey = (productId: string) => `accounts:${productId}`;

export const invalidateProductCaches = (productId: string) => {
  cache.delete(productKey(productId));
  cache.delete(accountsKey(productId));
};

const getProductCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
  forceRefresh = false
): Promise<ProductRow | null> => {
  const key = productKey(productId);
  if (!forceRefresh) {
    const cached = getCached<ProductRow | null>(key);
    if (cached) {
      return cached;
    }
  }

  return withInFlight(key, async () => {
    if (!forceRefresh) {
      const existing = getCached<ProductRow | null>(key);
      if (existing) {
        return existing;
      }
    }

    const { data, error } = await supabase
      .from('products')
      .select('id, name, product_type, available_accounts')
      .eq('id', productId)
      .single();

    const result = !error && data ? (data as ProductRow) : null;
    setCached(key, result);
    return result;
  });
};

const getAccountsCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
  forceRefresh = false
): Promise<AccountRow[]> => {
  const key = accountsKey(productId);
  if (!forceRefresh) {
    const cached = getCached<AccountRow[]>(key);
    if (cached) {
      return cached;
    }
  }

  return withInFlight(key, async () => {
    if (!forceRefresh) {
      const existing = getCached<AccountRow[]>(key);
      if (existing) {
        return existing;
      }
    }

    const { data, error } = await supabase
      .from('product_accounts')
      .select('id, email, password, status, created_at, used_at, variant_id, expired_date, product_variants(name)')
      .eq('product_id', productId)
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    const result = (data || []) as AccountRow[];
    setCached(key, result);
    return result;
  });
};

const recountAvailableAccounts = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string
): Promise<number> => {
  const { count } = await supabase
    .from('product_accounts')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', productId)
    .eq('status', 'available');

  const totalAvailable = count || 0;
  await supabase
    .from('products')
    .update({ available_accounts: totalAvailable })
    .eq('id', productId);

  return totalAvailable;
};

const recountVariantStock = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
  variantId: string
): Promise<void> => {
  const { count } = await supabase
    .from('product_accounts')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', productId)
    .eq('variant_id', variantId)
    .eq('status', 'available');

  await supabase
    .from('product_variants')
    .update({ stock_quantity: count || 0 })
    .eq('id', variantId);
};

const toValidVariantId = (value: unknown): string | null => {
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const toImportAccounts = (value: unknown): ImportAccountInput[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value as ImportAccountInput[];
};

const validateExpiredDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }

  const expiredDate = new Date(value);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (Number.isNaN(expiredDate.getTime())) {
    return 'Invalid expired_date format. Use YYYY-MM-DD format.';
  }

  if (expiredDate < today) {
    return 'Expired date cannot be in the past.';
  }

  return null;
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const { productId } = await params;
    const forceRefresh = new URL(request.url).searchParams.get('refresh') === 'true';
    const supabase = createServiceRoleSupabase();

    const product = await getProductCached(supabase, productId, forceRefresh);
    if (!product) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    if (product.product_type !== 'digital') {
      return NextResponse.json({ success: false, error: 'Product is not digital' }, { status: 400 });
    }

    let accounts: AccountRow[];
    try {
      accounts = await getAccountsCached(supabase, productId, forceRefresh);
    } catch (error) {
      logger.error('Error fetching accounts:', error);
      return NextResponse.json({ success: false, error: 'Failed to fetch accounts' }, { status: 500 });
    }

    const availableCount = accounts.filter(acc => acc.status === 'available').length;
    const totalCount = accounts.length;

    return NextResponse.json({
      success: true,
      data: {
        product: {
          id: product.id,
          name: product.name,
          product_type: product.product_type,
          available_accounts: availableCount
        },
        available_count: availableCount,
        total_accounts: totalCount,
        accounts
      }
    });
  } catch (error) {
    logger.error('Error in GET /api/products/[productId]/accounts:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const { productId } = await params;
    const body = (await request.json()) as JsonMap;
    const accounts = toImportAccounts(body.accounts);
    const variantId = toValidVariantId(body.variant_id);
    const preview = body.preview === true;

    if (!Array.isArray(body.accounts)) {
      return NextResponse.json({ success: false, error: 'Accounts array is required' }, { status: 400 });
    }

    if (preview) {
      const validAccounts: ImportAccountInput[] = [];
      const invalidDetails: PreviewInvalidDetail[] = [];

      for (let i = 0; i < accounts.length; i++) {
        const account = accounts[i];
        const email = typeof account.email === 'string' ? account.email : '';
        const password = typeof account.password === 'string' ? account.password : '';

        if (!email || !password) {
          invalidDetails.push({
            line: i + 1,
            error: 'Missing email or password'
          });
        } else {
          validAccounts.push(account);
        }
      }

      const previewData: PreviewData = {
        valid_accounts: validAccounts.length,
        invalid_accounts: invalidDetails.length,
        total_accounts: accounts.length,
        invalid_details: invalidDetails,
        sample_accounts: validAccounts.slice(0, 3)
      };

      return NextResponse.json({
        success: true,
        preview: true,
        data: previewData
      });
    }

    const supabase = createServiceRoleSupabase();
    const product = await getProductCached(supabase, productId);

    if (!product) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    if (product.product_type !== 'digital') {
      return NextResponse.json({ success: false, error: 'Product is not digital' }, { status: 400 });
    }

    for (const account of accounts) {
      const email = typeof account.email === 'string' ? account.email : '';
      const password = typeof account.password === 'string' ? account.password : '';

      if (!email || !password) {
        return NextResponse.json(
          {
            success: false,
            error: 'Each account must have email and password'
          },
          { status: 400 }
        );
      }

      const expiredDateError = validateExpiredDate(account.expired_date);
      if (expiredDateError) {
        return NextResponse.json(
          {
            success: false,
            error: `${expiredDateError} (${email})`
          },
          { status: 400 }
        );
      }
    }

    try {
      const { data: rpcResult, error: importError } = await supabase.rpc('bulk_import_accounts', {
        p_product_id: productId,
        p_accounts: accounts,
        p_variant_id: variantId
      });

      if (importError) {
        const accountsToInsert = accounts.map(account => ({
          product_id: productId,
          variant_id: variantId,
          email: account.email,
          password: account.password,
          status: 'available',
          expired_date: account.expired_date || null,
          additional_info: account.additional_info || null
        }));

        const { data: insertResult, error: insertError } = await supabase
          .from('product_accounts')
          .insert(accountsToInsert)
          .select();

        if (insertError) {
          logger.error('Fallback insert error:', insertError);
          return NextResponse.json(
            {
              success: false,
              error: 'Failed to import accounts',
              details: insertError.message
            },
            { status: 500 }
          );
        }

        const totalAvailable = await recountAvailableAccounts(supabase, productId);
        if (variantId) {
          await recountVariantStock(supabase, productId, variantId);
        }

        invalidateProductCaches(productId);

        return NextResponse.json({
          success: true,
          data: {
            imported_count: insertResult?.length || 0,
            skipped_count: 0,
            total_available: totalAvailable,
            method: 'fallback_insert'
          }
        });
      }

      const resultArray = Array.isArray(rpcResult) ? (rpcResult as Array<JsonMap>) : [];
      const resultData = resultArray.length > 0 ? resultArray[0] : null;

      invalidateProductCaches(productId);

      return NextResponse.json({
        success: true,
        data: {
          imported_count: Number(resultData?.imported_count || 0),
          skipped_count: Number(resultData?.skipped_count || 0),
          total_available: Number(resultData?.total_available || 0),
          method: 'database_function',
          variant_id: variantId
        }
      });
    } catch (error) {
      logger.error('Error in bulk import:', error);
      return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
    }
  } catch (error) {
    logger.error('Error in POST /api/products/[productId]/accounts:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const { productId } = await params;
    const accountId = new URL(request.url).searchParams.get('account_id');

    if (!accountId) {
      return NextResponse.json({ success: false, error: 'account_id parameter is required' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const { error: deleteError } = await supabase
      .from('product_accounts')
      .delete()
      .eq('id', accountId)
      .eq('product_id', productId);

    if (deleteError) {
      logger.error('Error deleting account:', deleteError);
      return NextResponse.json({ success: false, error: 'Failed to delete account' }, { status: 500 });
    }

    const totalAvailable = await recountAvailableAccounts(supabase, productId);
    invalidateProductCaches(productId);

    return NextResponse.json({
      success: true,
      data: {
        message: 'Account deleted successfully',
        total_available: totalAvailable
      }
    });
  } catch (error) {
    logger.error('Error in DELETE /api/products/[productId]/accounts:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
