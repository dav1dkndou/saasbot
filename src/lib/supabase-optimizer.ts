import { SupabaseClient } from '@supabase/supabase-js';

import { logger } from './logger';

type FilterOperator = 'eq' | 'in' | 'gte' | 'lte' | 'ilike';
type SelectFilter = [column: string, operator: FilterOperator, value: unknown];

type SelectOptions = {
    cache?: boolean;
    cacheTtl?: number;
    limit?: number;
};

type SelectResult<T> = {
    data: T[] | null;
    error: string | null;
};

type BatchUpdateInput = {
    id: unknown;
    data: Record<string, unknown>;
};

type BatchResult = {
    data: unknown[] | null;
    error: string | null;
};

type CacheEntry = {
    data: unknown;
    expiresAt: number;
};

type BatchInsertJob = {
    op: 'insert';
    table: string;
    records: unknown[];
    resolve: (result: BatchResult) => void;
};

type BatchUpdateJob = {
    op: 'update';
    table: string;
    updates: BatchUpdateInput[];
    resolve: (result: BatchResult) => void;
};

type BatchJob = BatchInsertJob | BatchUpdateJob;

type FilterableQuery<TSelf> = {
    eq: (column: string, value: unknown) => TSelf;
    in: (column: string, values: unknown[]) => TSelf;
    gte: (column: string, value: unknown) => TSelf;
    lte: (column: string, value: unknown) => TSelf;
    ilike: (column: string, value: string) => TSelf;
};

class RequestDeduplicator {
    private pending = new Map<string, Promise<unknown>>();

    async deduplicate<T>(key: string, fn: () => Promise<T>): Promise<T> {
        const existing = this.pending.get(key);
        if (existing) {
            logger.dev('[Dedup] Cache hit for:', key);
            return existing as Promise<T>;
        }

        const promise = fn().finally(() => {
            this.pending.delete(key);
        });

        this.pending.set(key, promise);
        return promise;
    }

    clear(): void {
        this.pending.clear();
    }
}

class QueryCache {
    private cache = new Map<string, CacheEntry>();
    private readonly maxSize: number;
    private readonly defaultTtl: number;

    constructor(maxSize = 1000, defaultTtl = 60000) {
        this.maxSize = maxSize;
        this.defaultTtl = defaultTtl;
    }

    set(key: string, data: unknown, ttl = this.defaultTtl): void {
        const expiresAt = Date.now() + Math.max(1, ttl);

        if (this.cache.has(key)) {
            this.cache.delete(key);
        }

        this.cache.set(key, { data, expiresAt });
        this.ensureCapacity();
    }

    get<T>(key: string): T | null {
        const entry = this.cache.get(key);
        if (!entry) {
            return null;
        }

        if (Date.now() > entry.expiresAt) {
            this.cache.delete(key);
            return null;
        }

        this.cache.delete(key);
        this.cache.set(key, entry);
        return entry.data as T;
    }

    invalidate(pattern: string): void {
        for (const key of this.cache.keys()) {
            if (key.includes(pattern)) {
                this.cache.delete(key);
            }
        }
    }

    clear(): void {
        this.cache.clear();
    }

    stats(): { size: number; maxSize: number } {
        return { size: this.cache.size, maxSize: this.maxSize };
    }

    private ensureCapacity(): void {
        while (this.cache.size > this.maxSize) {
            const oldestKey = this.cache.keys().next().value as string | undefined;
            if (!oldestKey) {
                return;
            }
            this.cache.delete(oldestKey);
        }
    }
}

class RateLimiter {
    private requests = new Map<string, number[]>();
    private readonly maxRequests: number;
    private readonly timeWindowMs: number;

    constructor(maxRequests = 100, timeWindowMs = 60000) {
        this.maxRequests = maxRequests;
        this.timeWindowMs = timeWindowMs;
    }

    canRequest(key: string): boolean {
        const now = Date.now();
        const times = this.requests.get(key) || [];
        const validTimes = times.filter((time) => now - time < this.timeWindowMs);

        if (validTimes.length >= this.maxRequests) {
            logger.warn('[RateLimit] Limit exceeded for:', key);
            this.requests.set(key, validTimes);
            return false;
        }

        validTimes.push(now);
        this.requests.set(key, validTimes);
        return true;
    }

    reset(key: string): void {
        this.requests.delete(key);
    }

    clear(): void {
        this.requests.clear();
    }
}

export class SupabaseOptimizer {
    private dedup = new RequestDeduplicator();
    private cache = new QueryCache();
    private rateLimiter = new RateLimiter();
    private batchQueue: BatchJob[] = [];
    private batchTimer: NodeJS.Timeout | null = null;
    private readonly batchDelay = 50;
    private readonly batchSize = 50;

    constructor(private supabase: SupabaseClient) { }

    async select<T>(
        table: string,
        columns = '*',
        filters?: SelectFilter[],
        options?: SelectOptions
    ): Promise<SelectResult<T>> {
        const cacheKey = this.buildCacheKey(table, columns, filters);
        const shouldCache = options?.cache !== false;

        if (shouldCache) {
            const cached = this.cache.get<T[]>(cacheKey);
            if (cached) {
                logger.dev('[Cache] Hit:', cacheKey);
                return { data: cached, error: null };
            }
        }

        if (!this.rateLimiter.canRequest(table)) {
            return { data: null, error: 'Rate limit exceeded' };
        }

        return this.dedup.deduplicate(cacheKey, async (): Promise<SelectResult<T>> => {
            try {
                let query = this.supabase.from(table).select(columns);

                if (filters && filters.length > 0) {
                    query = this.applyFilters(query, filters);
                }

                if (options?.limit && options.limit > 0) {
                    query = query.limit(options.limit);
                }

                const { data, error } = await query;

                if (error) {
                    logger.error(`[Supabase] Select error on ${table}:`, error);
                    return { data: null, error: error.message };
                }

                const typedData = (data as T[]) || null;

                if (shouldCache && typedData) {
                    this.cache.set(cacheKey, typedData, options?.cacheTtl);
                }

                return { data: typedData, error: null };
            } catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                logger.error(`[Supabase] Select exception on ${table}:`, message);
                return { data: null, error: message };
            }
        });
    }

    async selectOne<T>(
        table: string,
        columns = '*',
        filters?: SelectFilter[],
        options?: Omit<SelectOptions, 'limit'>
    ): Promise<{ data: T | null; error: string | null }> {
        const result = await this.select<T>(table, columns, filters, { ...options, limit: 1 });

        return {
            data: result.data?.[0] || null,
            error: result.error
        };
    }

    async batchInsert(table: string, records: unknown[]): Promise<BatchResult> {
        if (!records.length) {
            return { data: [], error: null };
        }

        return new Promise<BatchResult>((resolve) => {
            this.batchQueue.push({
                op: 'insert',
                table,
                records,
                resolve
            });

            this.scheduleBatchFlush();
        });
    }

    async batchUpdate(table: string, updates: Array<{ id: unknown; data: unknown }>): Promise<BatchResult> {
        if (!updates.length) {
            return { data: [], error: null };
        }

        const normalizedUpdates: BatchUpdateInput[] = updates.map(({ id, data }) => ({
            id,
            data: typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
        }));

        return new Promise<BatchResult>((resolve) => {
            this.batchQueue.push({
                op: 'update',
                table,
                updates: normalizedUpdates,
                resolve
            });

            this.scheduleBatchFlush();
        });
    }

    invalidateCache(pattern: string): void {
        this.cache.invalidate(pattern);
    }

    getStats(): { cache: { size: number; maxSize: number }; batch: { pending: number } } {
        return {
            cache: this.cache.stats(),
            batch: { pending: this.batchQueue.length }
        };
    }

    clear(): void {
        this.cache.clear();
        this.dedup.clear();
        this.rateLimiter.clear();
    }

    private buildCacheKey(table: string, columns: string, filters?: SelectFilter[]): string {
        return `select:${table}:${columns}:${JSON.stringify(filters || [])}`;
    }

    private applyFilters<TQuery extends FilterableQuery<TQuery>>(query: TQuery, filters: SelectFilter[]): TQuery {
        return filters.reduce((current, [column, operator, value]) => {
            if (operator === 'eq') {
                return current.eq(column, value);
            }

            if (operator === 'in') {
                return current.in(column, Array.isArray(value) ? value : [value]);
            }

            if (operator === 'gte') {
                return current.gte(column, value);
            }

            if (operator === 'lte') {
                return current.lte(column, value);
            }

            if (operator === 'ilike') {
                return current.ilike(column, String(value));
            }

            return current;
        }, query);
    }

    private scheduleBatchFlush(): void {
        if (this.batchTimer) {
            clearTimeout(this.batchTimer);
            this.batchTimer = null;
        }

        if (this.batchQueue.length >= this.batchSize) {
            void this.flushBatch();
            return;
        }

        this.batchTimer = setTimeout(() => {
            void this.flushBatch();
        }, this.batchDelay);
    }

    private async flushBatch(): Promise<void> {
        if (this.batchTimer) {
            clearTimeout(this.batchTimer);
            this.batchTimer = null;
        }

        if (this.batchQueue.length === 0) {
            return;
        }

        const jobs = this.batchQueue.splice(0, this.batchSize);

        await Promise.all(jobs.map(async (job) => {
            if (job.op === 'insert') {
                await this.runInsertBatch(job);
                return;
            }

            await this.runUpdateBatch(job);
        }));

        if (this.batchQueue.length > 0) {
            this.scheduleBatchFlush();
        }
    }

    private async runInsertBatch(job: BatchInsertJob): Promise<void> {
        try {
            const { data, error } = await this.supabase.from(job.table).insert(job.records).select();

            if (error) {
                logger.error(`[Supabase] Batch insert error on ${job.table}:`, error);
                job.resolve({ data: null, error: error.message });
                return;
            }

            job.resolve({ data: (data as unknown[]) || [], error: null });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            logger.error(`[Supabase] Batch insert exception on ${job.table}:`, message);
            job.resolve({ data: null, error: message });
        }
    }

    private async runUpdateBatch(job: BatchUpdateJob): Promise<void> {
        try {
            const updates = await Promise.all(
                job.updates.map(async ({ id, data }) => {
                    const { data: updated, error } = await this.supabase
                        .from(job.table)
                        .update(data)
                        .eq('id', id)
                        .select();

                    if (error) {
                        throw new Error(error.message);
                    }

                    return updated || [];
                })
            );

            const flattened = updates.flat();
            job.resolve({ data: flattened, error: null });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            logger.error(`[Supabase] Batch update exception on ${job.table}:`, message);
            job.resolve({ data: null, error: message });
        }
    }
}

let optimizer: SupabaseOptimizer | null = null;

export function initSupabaseOptimizer(supabase: SupabaseClient): SupabaseOptimizer {
    if (!optimizer) {
        optimizer = new SupabaseOptimizer(supabase);
    }

    return optimizer;
}

export function getSupabaseOptimizer(): SupabaseOptimizer {
    if (!optimizer) {
        throw new Error('SupabaseOptimizer not initialized. Call initSupabaseOptimizer first.');
    }

    return optimizer;
}
