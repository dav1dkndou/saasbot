import { NextRequest, NextResponse } from 'next/server'
import { ordersService } from '@/services/orders'
import {
  withErrorHandler,
  getPaginationParams,
  parseQueryParams,
  parseBody,
  validateRequired,
  ValidationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type BotOrdersResult = Awaited<ReturnType<typeof ordersService.getOrdersByBotToken>>
type TelegramOrdersResult = Awaited<ReturnType<typeof ordersService.getOrdersByTelegramId>>

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

const ORDERS_CACHE_TTL_MS = 20_000
const botOrdersCache = new Map<string, CacheEntry<BotOrdersResult>>()
const telegramOrdersCache = new Map<string, CacheEntry<TelegramOrdersResult>>()
const inFlightRequests = new Map<string, Promise<unknown>>()

const getCached = <T>(cache: Map<string, CacheEntry<T>>, key: string): T | null => {
  const entry = cache.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key)
    }
    return null
  }
  return entry.data
}

const setCached = <T>(cache: Map<string, CacheEntry<T>>, key: string, data: T) => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ORDERS_CACHE_TTL_MS
  })
}

const withInFlight = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
  const existing = inFlightRequests.get(key)
  if (existing) {
    return existing as Promise<T>
  }

  const pending = loader().finally(() => {
    inFlightRequests.delete(key)
  })
  inFlightRequests.set(key, pending as Promise<unknown>)
  return pending
}

const getOrdersByBotTokenCached = async (botToken: string, limit: number, offset: number): Promise<BotOrdersResult> => {
  const cacheKey = `${botToken}:${limit}:${offset}`
  const cached = getCached(botOrdersCache, cacheKey)
  if (cached) {
    return cached
  }

  return withInFlight(`botOrders:${cacheKey}`, async () => {
    const fromCache = getCached(botOrdersCache, cacheKey)
    if (fromCache) {
      return fromCache
    }

    const result = await ordersService.getOrdersByBotToken(botToken, {
      limit,
      offset,
      page: 1,
    })
    setCached(botOrdersCache, cacheKey, result)
    return result
  })
}

const getOrdersByTelegramIdCached = async (telegramId: number): Promise<TelegramOrdersResult> => {
  const cacheKey = String(telegramId)
  const cached = getCached(telegramOrdersCache, cacheKey)
  if (cached) {
    return cached
  }

  return withInFlight(`telegramOrders:${cacheKey}`, async () => {
    const fromCache = getCached(telegramOrdersCache, cacheKey)
    if (fromCache) {
      return fromCache
    }

    const result = await ordersService.getOrdersByTelegramId(telegramId)
    setCached(telegramOrdersCache, cacheKey, result)
    return result
  })
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url)
  const pagination = getPaginationParams(request)

  if (params.bot_token) {
    const result = await getOrdersByBotTokenCached(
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
  }

  if (params.telegram_id) {
    const telegramId = parseInt(params.telegram_id)
    if (isNaN(telegramId)) {
      throw new ValidationError('Invalid Telegram ID')
    }

    const orders = await getOrdersByTelegramIdCached(telegramId)
    return NextResponse.json({
      success: true,
      data: orders,
      count: orders.length,
    })
  }

  throw new ValidationError('telegram_id or bot_token is required')
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{
    action?: string
    order_id?: string
    telegram_user_id?: number
    bot_token?: string
    limit?: number
    offset?: number
  }>(request)

  if (body.bot_token && !body.action) {
    const result = await getOrdersByBotTokenCached(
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
  }

  if (!body.action) {
    throw new ValidationError('Action is required')
  }

  if (body.action === 'confirm_payment') {
    validateRequired(body, ['order_id'])
    await ordersService.confirmPayment({
      orderId: body.order_id!,
      telegramUserId: body.telegram_user_id || 0,
      botToken: body.bot_token,
    })
    return NextResponse.json({ success: true, message: 'Payment confirmed and customer notified' })
  }

  if (body.action === 'send_reminder') {
    validateRequired(body, ['order_id', 'telegram_user_id', 'bot_token'])
    await ordersService.sendReminder({
      orderId: body.order_id!,
      telegramUserId: body.telegram_user_id!,
      botToken: body.bot_token!,
    })
    return NextResponse.json({ success: true, message: 'Reminder sent' })
  }

  throw new ValidationError('Invalid action')
})
