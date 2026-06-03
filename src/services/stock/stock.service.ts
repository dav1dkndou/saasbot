import { createServiceRoleSupabase } from '@/lib/supabase';
import { serverCache } from '@/lib/server-cache';
import { CACHE_TTL } from '@/lib/cache-keys';
import type { GetStockParams, GetStockResult, ImportAccountsParams, ImportAccountsResult, DeleteAccountsParams, DeleteAccountsResult, StockStats, StockSortBy, SortOrder } from './types';

const TABLE_PRODUCT_ACCOUNTS = 'product_accounts';
const TABLE_PRODUCT_VARIANTS = 'product_variants';

const SORT_ASC = 'asc';
const SORT_PRODUCT = 'product';
const SORT_VARIANT = 'variant';

const ERROR_VARIANT_NOT_FOUND = 'Variant not found or access denied';
const ERROR_IMPORT_ACCOUNTS = 'Failed to import accounts';
const ERROR_ACCOUNTS_NOT_FOUND = 'Account(s) not found or access denied';
const ERROR_DELETE_ACCOUNTS = 'Failed to delete account(s)';

const STATUS_AVAILABLE = 'available' as const;

const ALL_FILTER = 'all';

type QueryOrderOptions = {
  ascending?: boolean;
  nullsFirst?: boolean;
};

interface StockQueryBuilder {
  eq(column: string, value: unknown): StockQueryBuilder;
  not(column: string, operator: string, value: unknown): StockQueryBuilder;
  filter(column: string, operator: string, value: unknown): StockQueryBuilder;
  ilike(column: string, pattern: string): StockQueryBuilder;
  order(column: string, options?: QueryOrderOptions): StockQueryBuilder;
}

class StockService {
  private getCacheKey(params: GetStockParams): string {
    const { userId, pagination, filters } = params;
    const { page, limit } = pagination;
    const { storeId, productId, variantId, status, search, sortBy = 'created_at', sortOrder = 'desc' } = filters;

    return `stock:${userId}:${page}:${limit}:${storeId || ALL_FILTER}:${productId || ALL_FILTER}:${variantId || ALL_FILTER}:${status || ALL_FILTER}:${search || ''}:${sortBy}:${sortOrder}`;
  }

  private applyStockFilters<TQuery extends StockQueryBuilder>(
    query: TQuery,
    userId: string,
    filters: GetStockParams['filters']
  ): TQuery {
    const { storeId, productId, variantId, status, search } = filters;

    let nextQuery: StockQueryBuilder = query;

    nextQuery = nextQuery.eq('products.stores.user_id', userId);

    if (storeId && storeId !== ALL_FILTER) {
      nextQuery = nextQuery.eq('products.store_id', storeId);
    }
    if (productId && productId !== ALL_FILTER) {
      nextQuery = nextQuery.eq('product_id', productId);
    }
    if (variantId && variantId !== ALL_FILTER) {
      nextQuery = nextQuery.eq('variant_id', variantId);
    }
    if (status && status !== ALL_FILTER) {
      nextQuery = nextQuery.eq('status', status);
    }
    if (search) {
      const isUUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(search);
      const isPartialUUID = /^[0-9a-f-]{4,}$/i.test(search) && search.includes('-');

      if (isUUID) {
        nextQuery = nextQuery.eq('order_id', search);
      } else if (isPartialUUID) {
        nextQuery = nextQuery
          .not('order_id', 'is', null)
          .filter('order_id', 'ilike', `%${search}%`);
      } else {
        nextQuery = nextQuery.ilike('email', `%${search}%`);
      }
    }

    return nextQuery as TQuery;
  }

  private applyStockSorting<TQuery extends StockQueryBuilder>(
    query: TQuery,
    sortBy: StockSortBy | undefined,
    sortOrder: SortOrder | undefined
  ): TQuery {
    const resolvedSortBy = sortBy || 'created_at';
    const resolvedSortOrder = sortOrder || 'desc';
    const ascending = resolvedSortOrder === SORT_ASC;

    if (resolvedSortBy === SORT_PRODUCT) {
      return query.order('products(name)', { ascending }) as TQuery;
    }

    if (resolvedSortBy === SORT_VARIANT) {
      return query.order('product_variants(name)', { ascending, nullsFirst: false }) as TQuery;
    }

    return query.order(resolvedSortBy, { ascending, nullsFirst: false }) as TQuery;
  }

  private async invalidateUserStockCache(userId: string): Promise<void> {
    await serverCache.deletePattern(`stock:${userId}:*`);
    await serverCache.deletePattern(`variants:${userId}:*`);
  }

  async getStock(params: GetStockParams): Promise<GetStockResult> {
    const { userId, pagination, filters, skipCache = false } = params;
    const { page, limit } = pagination;
    const offset = (page - 1) * limit;

    const cacheKey = this.getCacheKey(params);

    const fetchData = async (): Promise<GetStockResult> => {
      const supabase = createServiceRoleSupabase();

      let query = supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .select(
          `
          *,
          products!inner(id, name, store_id, stores!inner(user_id)),
          product_variants(id, name)
        `,
          { count: 'exact' }
        );

      query = this.applyStockFilters(query, userId, filters);
      query = this.applyStockSorting(query, filters.sortBy, filters.sortOrder);

      const { data, count, error } = await query.range(offset, offset + limit - 1);

      if (error) {
        console.error('Error fetching stock:', error);
        throw error;
      }

      const stats = await this.getStockStats(userId, filters.productId, filters.variantId);

      return {
        success: true,
        data: data || [],
        stats,
        pagination: {
          page,
          limit,
          total: count || 0,
          totalPages: Math.ceil((count || 0) / limit)
        }
      };
    };

    if (skipCache) {
      return fetchData();
    }

    return serverCache.getOrSet(cacheKey, fetchData, { ttl: CACHE_TTL.STOCK });
  }

  private async getStockStats(userId: string, productId?: string, variantId?: string): Promise<StockStats> {
    const supabase = createServiceRoleSupabase();

    const { data, error } = await supabase.rpc('get_stock_stats', {
      p_user_id: userId,
      p_product_id: productId && productId !== ALL_FILTER ? productId : null,
      p_variant_id: variantId && variantId !== ALL_FILTER ? variantId : null
    });

    if (error) throw error;

    return data as StockStats;
  }

  async importAccounts(params: ImportAccountsParams): Promise<ImportAccountsResult> {
    const { userId, variantId, accounts, expiredDate } = params;
    const supabase = createServiceRoleSupabase();

    const { data: variant, error: variantError } = await supabase
      .from(TABLE_PRODUCT_VARIANTS)
      .select('id, product_id, products!inner(stores!inner(user_id))')
      .eq('id', variantId)
      .eq('products.stores.user_id', userId)
      .single();

    if (variantError || !variant) {
      throw new Error(ERROR_VARIANT_NOT_FOUND);
    }

    const accountsToInsert = accounts.map(acc => ({
      product_id: variant.product_id,
      variant_id: variantId,
      email: acc.email,
      password: acc.password,
      status: STATUS_AVAILABLE,
      expired_date: expiredDate || null
    }));

    const { data: inserted, error: insertError } = await supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .insert(accountsToInsert)
      .select();

    if (insertError) {
      console.error('Error inserting accounts:', insertError);
      throw new Error(ERROR_IMPORT_ACCOUNTS);
    }

    await supabase.rpc('increment_stock_quantity', {
      p_variant_id: variantId,
      p_amount: accounts.length
    });

    await this.invalidateUserStockCache(userId);

    return {
      success: true,
      data: {
        imported: inserted?.length || 0
      }
    };
  }

  async deleteAccounts(params: DeleteAccountsParams): Promise<DeleteAccountsResult> {
    const { userId, ids } = params;
    const supabase = createServiceRoleSupabase();

    const { data: accounts, error: accountsError } = await supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select('id, products!inner(stores!inner(user_id))')
      .in('id', ids)
      .eq('products.stores.user_id', userId);

    if (accountsError || !accounts || accounts.length === 0) {
      throw new Error(ERROR_ACCOUNTS_NOT_FOUND);
    }

    const { error: deleteError } = await supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .delete()
      .in(
        'id',
        accounts.map(a => a.id)
      );

    if (deleteError) {
      console.error('Error deleting accounts:', deleteError);
      throw new Error(ERROR_DELETE_ACCOUNTS);
    }

    await this.invalidateUserStockCache(userId);

    return {
      success: true,
      message: `${accounts.length} account(s) deleted successfully`,
      deleted: accounts.length
    };
  }
}

export const stockService = new StockService();
