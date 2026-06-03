import { NextRequest } from 'next/server'
import { transactionsService } from '@/services/transactions'
import type { BalanceTransactionStatus, BalanceTransactionType } from '@/services/transactions/types'
import {
  withErrorHandler,
  paginatedResponse,
  getPaginationParams,
  parseQueryParams,
  parseBody,
  validateRequired,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type PaginatedTransactionResult = Awaited<ReturnType<typeof transactionsService.getTransactionsByBotToken>>

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const TRANSACTIONS_CACHE_TTL_MS = 20_000
const transactionsCache = new Map<string, CacheEntry<PaginatedTransactionResult>>()
const transactionsInFlight = new Map<string, Promise<PaginatedTransactionResult>>()

function getCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = cache.get(key)
  if (!hit) {
    return null
  }

  if (hit.expiresAt <= Date.now()) {
    cache.delete(key)
    return null
  }

  return hit.value
}

function setCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  })
}

function normalizeLimit(limit: number | undefined, fallback: number): number {
  if (typeof limit !== 'number' || Number.isNaN(limit) || limit <= 0) {
    return fallback
  }
  return Math.floor(limit)
}

function normalizeOffset(offset: number | undefined, fallback: number): number {
  if (typeof offset !== 'number' || Number.isNaN(offset) || offset < 0) {
    return fallback
  }
  return Math.floor(offset)
}

function parseStatus(value: string | undefined): BalanceTransactionStatus | undefined {
  if (value === 'pending' || value === 'success' || value === 'failed') {
    return value
  }
  return undefined
}

function parseType(value: string | undefined): BalanceTransactionType | undefined {
  if (value === 'credit' || value === 'debit' || value === 'refund') {
    return value
  }
  return undefined
}

function toFiltersKey(filters: { status?: BalanceTransactionStatus; type?: BalanceTransactionType }): string {
  return JSON.stringify({
    status: filters.status ?? null,
    type: filters.type ?? null,
  })
}

async function getTransactionsCached(
  botToken: string,
  pagination: { limit: number; offset: number; page?: number },
  filters: { status?: BalanceTransactionStatus; type?: BalanceTransactionType }
): Promise<PaginatedTransactionResult> {
  const cacheKey = `bot:${botToken}:limit:${pagination.limit}:offset:${pagination.offset}:filters:${toFiltersKey(filters)}`
  const cached = getCacheValue(transactionsCache, cacheKey)
  if (cached) {
    return cached
  }

  const existingRequest = transactionsInFlight.get(cacheKey)
  if (existingRequest) {
    return existingRequest
  }

  const request = transactionsService.getTransactionsByBotToken(botToken, pagination, filters)
  transactionsInFlight.set(cacheKey, request)

  try {
    const result = await request
    setCacheValue(transactionsCache, cacheKey, result, TRANSACTIONS_CACHE_TTL_MS)
    return result
  } finally {
    transactionsInFlight.delete(cacheKey)
  }
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url)
  validateRequired(params, ['bot_token'])

  const parsedPagination = getPaginationParams(request)
  const pagination = {
    ...parsedPagination,
    limit: normalizeLimit(parsedPagination.limit, 10),
    offset: normalizeOffset(parsedPagination.offset, 0),
  }
  const filters = { status: parseStatus(params.status) }

  const result = await getTransactionsCached(
    params.bot_token,
    pagination,
    filters
  )

  return paginatedResponse(result.data, {
    total: result.total,
    limit: result.limit,
    offset: result.offset,
  }, 'data')
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{ bot_token: string; limit?: number; offset?: number; status?: string; type?: string }>(request)
  validateRequired(body, ['bot_token'])

  const pagination = {
    limit: normalizeLimit(body.limit, 10),
    offset: normalizeOffset(body.offset, 0),
    page: 1,
  }
  const filters = { type: parseType(body.type ?? body.status) }

  const result = await getTransactionsCached(
    body.bot_token,
    pagination,
    filters
  )

  return paginatedResponse(result.data, {
    total: result.total,
    limit: result.limit,
    offset: result.offset,
  }, 'data')
})
