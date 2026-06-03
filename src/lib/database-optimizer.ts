import 'server-only';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

type QueryPayload<TData = unknown, TError = unknown> = {
  data: TData;
  error: TError;
};

type CacheEntry = QueryPayload & {
  timestamp: number;
  ttl: number;
};

type QueryCache = Record<string, CacheEntry>;

type QueryBuilderResult<TData = unknown, TError = unknown> = QueryPayload<TData, TError>;

type QueryBuilder<TResult extends QueryBuilderResult = QueryBuilderResult> = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any
) => Promise<TResult> | TResult;

type QueryOptions = {
  cacheTTL?: number;
  skipCache?: boolean;
  cacheKey?: string;
};

type QueryResponse<TData = unknown, TError = unknown> = {
  data: TData;
  error: TError;
  fromCache: boolean;
  duration: number;
};

type BatchQueryItem<TResult extends QueryBuilderResult = QueryBuilderResult> = {
  table: string;
  queryBuilder: QueryBuilder<TResult>;
  options?: QueryOptions;
};

interface DatabaseOptimizerConfig {
  enableQueryCache?: boolean;
  defaultCacheTTL?: number;
  enableQueryLogging?: boolean;
  enableSlowQueryDetection?: boolean;
  slowQueryThreshold?: number;
}

export class DatabaseOptimizer {
  private queryCache: QueryCache = {};
  private config: DatabaseOptimizerConfig;
  private _supabase: ReturnType<typeof createServiceRoleSupabase> | null = null;

  private get supabase() {
    if (!this._supabase) {
      this._supabase = createServiceRoleSupabase();
    }
    return this._supabase;
  }

  constructor(config: DatabaseOptimizerConfig = {}) {
    this.config = {
      enableQueryCache: true,
      defaultCacheTTL: 300,
      enableQueryLogging: true,
      enableSlowQueryDetection: true,
      slowQueryThreshold: 1000,
      ...config
    };
  }

  private generateCacheKey(table: string, query: unknown): string {
    return `${table}:${JSON.stringify(query)}`;
  }

  private isCacheValid(cacheKey: string): boolean {
    const cached = this.queryCache[cacheKey];
    if (!cached) return false;

    const now = Date.now();
    return now - cached.timestamp < cached.ttl * 1000;
  }

  private getFromCache(cacheKey: string): QueryPayload | null {
    if (!this.config.enableQueryCache) return null;

    if (this.isCacheValid(cacheKey)) {
      logger.dev(`[DatabaseOptimizer] Cache hit: ${cacheKey}`);
      const cached = this.queryCache[cacheKey];
      return { data: cached.data, error: cached.error };
    }

    delete this.queryCache[cacheKey];
    return null;
  }

  private setCache(cacheKey: string, payload: QueryPayload, ttl?: number): void {
    if (!this.config.enableQueryCache) return;

    this.queryCache[cacheKey] = {
      data: payload.data,
      error: payload.error,
      timestamp: Date.now(),
      ttl: ttl || this.config.defaultCacheTTL!
    };

    logger.dev(`[DatabaseOptimizer] Cached: ${cacheKey}`);
  }

  public clearCache(pattern?: string): void {
    if (pattern) {
      Object.keys(this.queryCache).forEach(key => {
        if (key.includes(pattern)) {
          delete this.queryCache[key];
        }
      });
      logger.dev(`[DatabaseOptimizer] Cleared cache for pattern: ${pattern}`);
    } else {
      this.queryCache = {};
      logger.dev('[DatabaseOptimizer] Cleared all cache');
    }
  }

  public async query<TResult extends QueryBuilderResult>(
    table: string,
    queryBuilder: QueryBuilder<TResult>,
    options: QueryOptions = {}
  ): Promise<QueryResponse<TResult['data'], TResult['error']>> {
    const startTime = Date.now();
    const cacheKey = options.cacheKey || this.generateCacheKey(table, queryBuilder.toString());

    if (!options.skipCache) {
      const cachedData = this.getFromCache(cacheKey);
      if (cachedData) {
        return {
          data: cachedData.data,
          error: cachedData.error,
          fromCache: true,
          duration: Date.now() - startTime
        };
      }
    }

    try {
      const result = await queryBuilder(this.supabase.from(table)) as TResult;
      const duration = Date.now() - startTime;

      if (this.config.enableSlowQueryDetection && duration > this.config.slowQueryThreshold!) {
        logger.warn(`[DatabaseOptimizer] Slow query detected (${duration}ms):`, {
          table,
          cacheKey,
          duration
        });
      }

      if (this.config.enableQueryLogging) {
        logger.dev(`[DatabaseOptimizer] Query executed (${duration}ms):`, {
          table,
          fromCache: false,
          duration
        });
      }

      if (!result.error && !options.skipCache) {
        this.setCache(
          cacheKey,
          { data: result.data, error: result.error },
          options.cacheTTL
        );
      }

      return {
        data: result.data,
        error: result.error,
        fromCache: false,
        duration
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('[DatabaseOptimizer] Query error:', error);

      return {
        data: null as TResult['data'],
        error: error as TResult['error'],
        fromCache: false,
        duration
      };
    }
  }

  public async batchQuery<TResult extends QueryBuilderResult>(
    queries: Array<BatchQueryItem<TResult>>
  ): Promise<Array<QueryResponse<TResult['data'], TResult['error']>>> {
    logger.dev(`[DatabaseOptimizer] Executing batch query (${queries.length} queries)`);

    const startTime = Date.now();
    const results = await Promise.all(queries.map(({ table, queryBuilder, options }) => this.query(table, queryBuilder, options)));

    const duration = Date.now() - startTime;
    logger.dev(`[DatabaseOptimizer] Batch query completed (${duration}ms)`);

    return results;
  }

  public async getUserData(
    userId: string,
    options: {
      includeProfile?: boolean;
      includeSubscription?: boolean;
      includeBots?: boolean;
      includeStores?: boolean;
      cacheTTL?: number;
    } = {}
  ) {
    const { includeProfile = true, includeSubscription = true, includeBots = false, includeStores = false, cacheTTL = 300 } = options;

    const queryIndexes = {
      profile: -1,
      subscription: -1,
      bots: -1,
      stores: -1
    };

    const queries: Array<BatchQueryItem> = [];

    if (includeProfile) {
      queryIndexes.profile = queries.length;
      queries.push({
        table: 'profiles',
        queryBuilder: (client) =>
          (client as { select: (value: string) => { eq: (column: string, value: string) => { single: () => Promise<QueryBuilderResult> } } })
            .select('*')
            .eq('user_id', userId)
            .single(),
        options: { cacheTTL, cacheKey: `profile:${userId}` }
      });
    }

    if (includeSubscription) {
      queryIndexes.subscription = queries.length;
      queries.push({
        table: 'user_subscriptions',
        queryBuilder: (client) =>
          (client as { select: (value: string) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => { single: () => Promise<QueryBuilderResult> } } } })
            .select(
              `
            *,
            subscription_plans(*)
          `
            )
            .eq('user_id', userId)
            .eq('status', 'active')
            .single(),
        options: { cacheTTL, cacheKey: `subscription:${userId}` }
      });
    }

    if (includeBots) {
      queryIndexes.bots = queries.length;
      queries.push({
        table: 'bots',
        queryBuilder: (client) =>
          (client as { select: (value: string) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => Promise<QueryBuilderResult> } } })
            .select('id, name, status, created_at')
            .eq('user_id', userId)
            .eq('status', 'active'),
        options: { cacheTTL, cacheKey: `bots:${userId}` }
      });
    }

    if (includeStores) {
      queryIndexes.stores = queries.length;
      queries.push({
        table: 'stores',
        queryBuilder: (client) =>
          (client as { select: (value: string) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => Promise<QueryBuilderResult> } } })
            .select('id, name, status, created_at')
            .eq('user_id', userId)
            .eq('status', 'active'),
        options: { cacheTTL, cacheKey: `stores:${userId}` }
      });
    }

    const results = await this.batchQuery(queries);

    return {
      profile: queryIndexes.profile >= 0 ? results[queryIndexes.profile]?.data ?? null : null,
      subscription: queryIndexes.subscription >= 0 ? results[queryIndexes.subscription]?.data ?? null : null,
      bots: queryIndexes.bots >= 0 ? results[queryIndexes.bots]?.data ?? null : null,
      stores: queryIndexes.stores >= 0 ? results[queryIndexes.stores]?.data ?? null : null
    };
  }

  public getCacheStats(): {
    totalEntries: number;
    totalSize: number;
    oldestEntry: number;
    newestEntry: number;
  } {
    const entries = Object.values(this.queryCache);
    const now = Date.now();

    return {
      totalEntries: entries.length,
      totalSize: JSON.stringify(this.queryCache).length,
      oldestEntry: entries.length > 0 ? Math.min(...entries.map(e => now - e.timestamp)) : 0,
      newestEntry: entries.length > 0 ? Math.max(...entries.map(e => now - e.timestamp)) : 0
    };
  }

  public cleanupExpiredCache(): number {
    const initialCount = Object.keys(this.queryCache).length;

    Object.keys(this.queryCache).forEach(key => {
      if (!this.isCacheValid(key)) {
        delete this.queryCache[key];
      }
    });

    const removedCount = initialCount - Object.keys(this.queryCache).length;
    return removedCount;
  }
}

let _dbOptimizer: DatabaseOptimizer | null = null;

export function getDbOptimizer(): DatabaseOptimizer {
  if (!_dbOptimizer) {
    _dbOptimizer = new DatabaseOptimizer();

    if (typeof window === 'undefined') {
      setInterval(
        () => {
          _dbOptimizer?.cleanupExpiredCache();
        },
        10 * 60 * 1000
      );
    }
  }
  return _dbOptimizer;
}

export const dbOptimizer: DatabaseOptimizer = new Proxy({} as DatabaseOptimizer, {
  get(_, prop, receiver) {
    return Reflect.get(getDbOptimizer(), prop, receiver);
  }
});
