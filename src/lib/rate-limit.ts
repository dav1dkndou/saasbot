import { logger } from './logger';
import { getRedisClient } from './redis'

interface RateLimitStore {
  [key: string]: {
    count: number
    resetTime: number
  }
}

type RateLimitDecision = { allowed: boolean; remaining: number; resetTime: number }

const DEFAULT_MAX_REQUESTS = 10
const DEFAULT_WINDOW_MS = 15 * 60 * 1000
const RATE_LIMIT_KEY_PREFIX = 'ratelimit:'
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000

const rateLimitStore: RateLimitStore = {}

function buildRateLimitKey(identifier: string): string {
  return `${RATE_LIMIT_KEY_PREFIX}${identifier}`
}

function toWindowSeconds(windowMs: number): number {
  return Math.ceil(windowMs / 1000)
}

function calculateRemaining(maxRequests: number, count: number): number {
  return Math.max(0, maxRequests - count)
}

function fallbackToMemory(identifier: string, maxRequests: number, windowMs: number): RateLimitDecision {
  return checkRateLimit(identifier, maxRequests, windowMs)
}

function readMemoryEntry(key: string, now = Date.now()): { count: number; resetTime: number } | null {
  const entry = rateLimitStore[key]
  if (!entry) {
    return null
  }

  if (entry.resetTime < now) {
    delete rateLimitStore[key]
    return null
  }

  return entry
}

function writeMemoryEntry(key: string, count: number, resetTime: number): void {
  rateLimitStore[key] = { count, resetTime }
}

export async function checkRateLimitAsync(
  identifier: string,
  maxRequests: number = DEFAULT_MAX_REQUESTS,
  windowMs: number = DEFAULT_WINDOW_MS
): Promise<RateLimitDecision> {
  const redis = getRedisClient()
  const key = buildRateLimitKey(identifier)
  const windowSeconds = toWindowSeconds(windowMs)

  if (redis) {
    try {
      const multi = redis.multi()
      multi.incr(key)
      multi.ttl(key)

      const results = await multi.exec()
      if (!results) {
        return fallbackToMemory(identifier, maxRequests, windowMs)
      }

      const count = results[0][1] as number
      let ttl = results[1][1] as number

      if (ttl === -1) {
        await redis.expire(key, windowSeconds)
        ttl = windowSeconds
      }

      const resetTime = Date.now() + (ttl * 1000)

      if (count > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          resetTime
        }
      }

      return {
        allowed: true,
        remaining: calculateRemaining(maxRequests, count),
        resetTime
      }
    } catch (error) {
      logger.error('[RateLimit] Redis error, falling back to memory:', error)
    }
  }

  return fallbackToMemory(identifier, maxRequests, windowMs)
}

export function checkRateLimit(
  identifier: string,
  maxRequests: number = DEFAULT_MAX_REQUESTS,
  windowMs: number = DEFAULT_WINDOW_MS
): RateLimitDecision {
  const now = Date.now()
  const key = buildRateLimitKey(identifier)

  const existing = readMemoryEntry(key, now)
  if (!existing) {
    writeMemoryEntry(key, 0, now + windowMs)
  }

  const entry = rateLimitStore[key]

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: entry.resetTime
    }
  }

  entry.count++

  return {
    allowed: true,
    remaining: calculateRemaining(maxRequests, entry.count),
    resetTime: entry.resetTime
  }
}

export function cleanupRateLimits() {
  const now = Date.now()
  for (const key in rateLimitStore) {
    if (rateLimitStore[key].resetTime < now) {
      delete rateLimitStore[key]
    }
  }
}

export async function resetRateLimit(identifier: string) {
  const key = buildRateLimitKey(identifier)
  const redis = getRedisClient()

  if (redis) {
    try {
      await redis.del(key)
    } catch (error) {
      logger.error('[RateLimit] Redis error on reset:', error)
    }
  }

  delete rateLimitStore[key]
}

export async function getRateLimitStatus(identifier: string): Promise<{
  count: number
  remaining: number
  resetTime: number
} | null> {
  const key = buildRateLimitKey(identifier)
  const redis = getRedisClient()

  if (redis) {
    try {
      const [count, ttl] = await Promise.all([
        redis.get(key),
        redis.ttl(key)
      ])

      if (count === null || ttl === -2) {
        return null
      }

      const countNum = parseInt(count, 10)
      return {
        count: countNum,
        remaining: calculateRemaining(DEFAULT_MAX_REQUESTS, countNum),
        resetTime: Date.now() + (ttl * 1000)
      }
    } catch (error) {
      logger.error('[RateLimit] Redis error on status:', error)
    }
  }

  const entry = readMemoryEntry(key)
  if (!entry) {
    return null
  }

  return {
    count: entry.count,
    remaining: calculateRemaining(DEFAULT_MAX_REQUESTS, entry.count),
    resetTime: entry.resetTime
  }
}

if (typeof window === 'undefined') {
  setInterval(cleanupRateLimits, CLEANUP_INTERVAL_MS)
}

