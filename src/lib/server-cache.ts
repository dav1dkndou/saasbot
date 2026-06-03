import { logger } from './logger';
import { getRedisClient } from './redis';

const MAX_MEMORY_ITEMS = 1000;
const DEFAULT_TTL_SECONDS = 300;
const MEMORY_CLEANUP_INTERVAL_MS = 60000;

type MemoryCacheEntry = {
  data: string;
  expiresAt: number;
};

type RedisClient = NonNullable<ReturnType<typeof getRedisClient>>;

type CacheStats = {
  redisConnected: boolean;
  memorySize: number;
  redisKeys?: number;
};

const memoryCache = new Map<string, MemoryCacheEntry>();

interface CacheOptions {
  ttl?: number;
  forceRefresh?: boolean;
  memoryOnly?: boolean;
}

function isRedisReady(redis: ReturnType<typeof getRedisClient>): redis is RedisClient {
  return Boolean(redis && redis.status === 'ready');
}

function toExpiry(ttlSeconds: number): number {
  return Date.now() + ttlSeconds * 1000;
}

function normalizeTtl(ttl?: number): number {
  if (typeof ttl !== 'number' || Number.isNaN(ttl)) {
    return DEFAULT_TTL_SECONDS;
  }

  return Math.max(1, Math.floor(ttl));
}

function isMemoryEntryValid(entry: MemoryCacheEntry | undefined): entry is MemoryCacheEntry {
  return Boolean(entry && entry.expiresAt > Date.now());
}

function purgeExpiredMemoryEntries(): number {
  const now = Date.now();
  let cleared = 0;

  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt <= now) {
      memoryCache.delete(key);
      cleared++;
    }
  }

  return cleared;
}

function evictOldestIfNeeded(): void {
  if (memoryCache.size >= MAX_MEMORY_ITEMS) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) {
      memoryCache.delete(firstKey);
    }
  }
}

function writeToMemory(key: string, serialized: string, ttlSeconds: number): void {
  evictOldestIfNeeded();
  memoryCache.set(key, {
    data: serialized,
    expiresAt: toExpiry(ttlSeconds)
  });
}

function deleteFromMemoryByPattern(pattern: string): number {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  const regex = new RegExp(`^${escaped}$`);
  let deleted = 0;

  for (const key of memoryCache.keys()) {
    if (regex.test(key)) {
      memoryCache.delete(key);
      deleted++;
    }
  }

  return deleted;
}

export const serverCache = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const redis = getRedisClient();

      if (isRedisReady(redis)) {
        const data = await redis.get(key);
        if (data) {
          logger.dev(`[Cache] HIT (Redis): ${key}`);
          return JSON.parse(data) as T;
        }
      }

      const entry = memoryCache.get(key);
      if (isMemoryEntryValid(entry)) {
        logger.dev(`[Cache] HIT (Memory): ${key}`);
        return JSON.parse(entry.data) as T;
      }

      if (entry) {
        memoryCache.delete(key);
      }

      logger.dev(`[Cache] MISS: ${key}`);
      return null;
    } catch (error) {
      logger.error(`[Cache] Get error (${key}):`, error);
      return null;
    }
  },

  async set<T>(key: string, value: T, options: CacheOptions = {}): Promise<boolean> {
    const ttl = normalizeTtl(options.ttl);
    const { memoryOnly = false } = options;

    try {
      const serialized = JSON.stringify(value);
      const redis = getRedisClient();

      if (!memoryOnly && isRedisReady(redis)) {
        await redis.setex(key, ttl, serialized);
        logger.dev(`[Cache] SET (Redis): ${key} (TTL: ${ttl}s)`);
      }

      writeToMemory(key, serialized, ttl);

      if (memoryOnly || !isRedisReady(redis)) {
        logger.dev(`[Cache] SET (Memory): ${key} (TTL: ${ttl}s)`);
      }

      return true;
    } catch (error) {
      logger.error(`[Cache] Set error (${key}):`, error);
      return false;
    }
  },

  async delete(key: string): Promise<boolean> {
    try {
      const redis = getRedisClient();

      if (isRedisReady(redis)) {
        await redis.del(key);
      }

      memoryCache.delete(key);
      logger.dev(`[Cache] DELETE: ${key}`);
      return true;
    } catch (error) {
      logger.error(`[Cache] Delete error (${key}):`, error);
      return false;
    }
  },

  async deletePattern(pattern: string): Promise<number> {
    try {
      const redis = getRedisClient();
      let deleted = 0;

      if (isRedisReady(redis)) {
        const keys = await redis.keys(pattern);
        if (keys.length > 0) {
          deleted += await redis.del(...keys);
        }
      }

      deleted += deleteFromMemoryByPattern(pattern);

      logger.dev(`[Cache] DELETE PATTERN: ${pattern} (${deleted} keys)`);
      return deleted;
    } catch (error) {
      logger.error(`[Cache] Delete pattern error (${pattern}):`, error);
      return 0;
    }
  },

  async getOrSet<T>(key: string, fetcher: () => Promise<T>, options: CacheOptions = {}): Promise<T> {
    const { forceRefresh = false } = options;
    const ttl = normalizeTtl(options.ttl);

    if (!forceRefresh) {
      const cached = await this.get<T>(key);
      if (cached !== null) {
        return cached;
      }
    }

    const data = await fetcher();
    await this.set(key, data, { ...options, ttl });

    return data;
  },

  async clear(): Promise<void> {
    try {
      const redis = getRedisClient();

      if (isRedisReady(redis)) {
        await redis.flushdb();
      }

      memoryCache.clear();
      logger.dev('[Cache] Cleared all cache');
    } catch (error) {
      logger.error('[Cache] Clear error:', error);
    }
  },

  async getStats(): Promise<CacheStats> {
    const redis = getRedisClient();
    const stats: CacheStats = {
      redisConnected: isRedisReady(redis),
      memorySize: memoryCache.size
    };

    if (isRedisReady(redis)) {
      try {
        stats.redisKeys = await redis.dbsize();
      } catch {
      }
    }

    return stats;
  }
};

if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const cleared = purgeExpiredMemoryEntries();

    if (cleared > 0) {
      logger.dev(`[Cache] Cleared ${cleared} expired memory entries`);
    }
  }, MEMORY_CLEANUP_INTERVAL_MS);
}

export default serverCache;
