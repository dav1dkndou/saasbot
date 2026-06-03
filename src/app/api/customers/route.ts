import { NextRequest, NextResponse } from 'next/server'
import { customersService } from '@/services/customers'
import {
  withErrorHandler,
  getPaginationParams,
  parseQueryParams,
  parseBody,
  validateRequired,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type CustomerListResult = {
  data: unknown[]
  total: number
  limit: number
  offset: number
}

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

const CUSTOMER_LIST_CACHE_TTL_MS = 20_000
const customersListCache = new Map<string, CacheEntry<CustomerListResult>>()
const customersInFlight = new Map<string, Promise<CustomerListResult>>()

const getCachedCustomerList = (key: string): CustomerListResult | null => {
  const entry = customersListCache.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      customersListCache.delete(key)
    }
    return null
  }
  return entry.data
}

const setCachedCustomerList = (key: string, data: CustomerListResult) => {
  customersListCache.set(key, {
    data,
    expiresAt: Date.now() + CUSTOMER_LIST_CACHE_TTL_MS
  })
}

const getCustomersWithCache = async (botToken: string, limit: number, offset: number): Promise<CustomerListResult> => {
  const cacheKey = `${botToken}:${limit}:${offset}`
  const cached = getCachedCustomerList(cacheKey)
  if (cached) {
    return cached
  }

  const inFlightKey = `customers:${cacheKey}`
  const existing = customersInFlight.get(inFlightKey)
  if (existing) {
    return existing
  }

  const pending = customersService
    .getCustomersByBotToken(botToken, {
      limit,
      offset,
      page: 1
    })
    .then(result => {
      const payload: CustomerListResult = {
        data: result.data,
        total: result.total,
        limit: result.limit,
        offset: result.offset
      }
      setCachedCustomerList(cacheKey, payload)
      return payload
    })
    .finally(() => {
      customersInFlight.delete(inFlightKey)
    })

  customersInFlight.set(inFlightKey, pending)
  return pending
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url)
  validateRequired(params, ['bot_token'])

  const pagination = getPaginationParams(request)

  const result = await getCustomersWithCache(
    params.bot_token,
    pagination.limit,
    pagination.offset
  )

  return NextResponse.json({
    success: true,
    data: result.data,
    total: result.total,
    limit: result.limit,
    offset: result.offset
  })
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{ bot_token: string; limit?: number; offset?: number }>(request)
  validateRequired(body, ['bot_token'])

  const result = await getCustomersWithCache(
    body.bot_token,
    body.limit || 10,
    body.offset || 0
  )

  return NextResponse.json({
    success: true,
    data: result.data,
    total: result.total,
    limit: result.limit,
    offset: result.offset
  })
})
