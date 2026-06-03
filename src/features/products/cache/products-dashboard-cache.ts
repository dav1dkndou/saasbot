import type { ProductFilters, ProductListResult, ProductStats, Store } from '../types';

type CacheEntry<T> = {
    value: T;
    fetchedAt: number;
};

type CacheReadOptions = {
    allowStale?: boolean;
};

const STORES_CACHE_TTL_MS = 5 * 60 * 1000;
const PRODUCT_LIST_CACHE_TTL_MS = 60 * 1000;
const PRODUCT_STATS_CACHE_TTL_MS = 2 * 60 * 1000;
const CATEGORIES_CACHE_TTL_MS = 10 * 60 * 1000;

const storesCacheByUser = new Map<string, CacheEntry<Store[]>>();
const productListCacheByQuery = new Map<string, CacheEntry<ProductListResult>>();
const productStatsCacheByUser = new Map<string, CacheEntry<ProductStats>>();
const categoriesCacheByUser = new Map<string, CacheEntry<string[]>>();

const isEntryFresh = (fetchedAt: number, ttlMs: number) => Date.now() - fetchedAt < ttlMs;

const createListCacheKey = (userId: string, filters: ProductFilters): string => {
    const page = filters.page || 1;
    const limit = filters.limit || 5;
    const search = (filters.search || '').trim().toLowerCase();
    const category = filters.category || 'all';
    const status = filters.status || 'all';

    return [userId, page, limit, search, category, status].join('|');
};

function readCacheEntry<T>(
    cache: Map<string, CacheEntry<T>>,
    key: string,
    ttlMs: number,
    options?: CacheReadOptions,
): T | null {
    const entry = cache.get(key);
    if (!entry) {
        return null;
    }

    if (options?.allowStale) {
        return entry.value;
    }

    if (!isEntryFresh(entry.fetchedAt, ttlMs)) {
        cache.delete(key);
        return null;
    }

    return entry.value;
}

function writeCacheEntry<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
    cache.set(key, {
        value,
        fetchedAt: Date.now(),
    });
}

export function getCachedStores(userId: string, options?: CacheReadOptions): Store[] | null {
    return readCacheEntry(storesCacheByUser, userId, STORES_CACHE_TTL_MS, options);
}

export function setCachedStores(userId: string, stores: Store[]): void {
    writeCacheEntry(storesCacheByUser, userId, stores);
}

export function getCachedProductList(
    userId: string,
    filters: ProductFilters,
    options?: CacheReadOptions,
): ProductListResult | null {
    return readCacheEntry(productListCacheByQuery, createListCacheKey(userId, filters), PRODUCT_LIST_CACHE_TTL_MS, options);
}

export function setCachedProductList(userId: string, filters: ProductFilters, data: ProductListResult): void {
    writeCacheEntry(productListCacheByQuery, createListCacheKey(userId, filters), data);
}

export function getCachedProductStats(userId: string, options?: CacheReadOptions): ProductStats | null {
    return readCacheEntry(productStatsCacheByUser, userId, PRODUCT_STATS_CACHE_TTL_MS, options);
}

export function setCachedProductStats(userId: string, stats: ProductStats): void {
    writeCacheEntry(productStatsCacheByUser, userId, stats);
}

export function getCachedCategories(userId: string, options?: CacheReadOptions): string[] | null {
    return readCacheEntry(categoriesCacheByUser, userId, CATEGORIES_CACHE_TTL_MS, options);
}

export function setCachedCategories(userId: string, categories: string[]): void {
    writeCacheEntry(categoriesCacheByUser, userId, categories);
}

export function clearProductsDashboardCacheForUser(userId: string): void {
    storesCacheByUser.delete(userId);
    productStatsCacheByUser.delete(userId);
    categoriesCacheByUser.delete(userId);

    const prefix = `${userId}|`;
    for (const key of productListCacheByQuery.keys()) {
        if (key.startsWith(prefix)) {
            productListCacheByQuery.delete(key);
        }
    }
}

export function clearAllProductsDashboardCache(): void {
    storesCacheByUser.clear();
    productListCacheByQuery.clear();
    productStatsCacheByUser.clear();
    categoriesCacheByUser.clear();
}
