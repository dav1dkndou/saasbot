import { NextRequest } from 'next/server'
import { notificationsService } from '@/services/notifications'
import { validateUserSession } from '@/lib/auth-utils'
import {
  withErrorHandler,
  successResponse,
  errorResponse,
  parseQueryParams,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type NotificationsResult = Awaited<ReturnType<typeof notificationsService.getNotifications>>

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

const NOTIFICATIONS_CACHE_TTL_MS = 20_000
const notificationsCache = new Map<string, CacheEntry<NotificationsResult>>()
const notificationsInFlight = new Map<string, Promise<NotificationsResult>>()

const getCachedNotifications = (key: string): NotificationsResult | null => {
  const entry = notificationsCache.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      notificationsCache.delete(key)
    }
    return null
  }
  return entry.data
}

const setCachedNotifications = (key: string, value: NotificationsResult) => {
  notificationsCache.set(key, {
    data: value,
    expiresAt: Date.now() + NOTIFICATIONS_CACHE_TTL_MS
  })
}

const getNotificationsWithCache = async (userId: string, limit: number, since: string | null): Promise<NotificationsResult> => {
  const cacheKey = `${userId}:${limit}:${since ?? 'null'}`
  const cached = getCachedNotifications(cacheKey)
  if (cached) {
    return cached
  }

  const inFlightKey = `notifications:${cacheKey}`
  const existing = notificationsInFlight.get(inFlightKey)
  if (existing) {
    return existing
  }

  const pending = notificationsService
    .getNotifications({
      userId,
      limit,
      since,
    })
    .then(result => {
      setCachedNotifications(cacheKey, result)
      return result
    })
    .finally(() => {
      notificationsInFlight.delete(inFlightKey)
    })

  notificationsInFlight.set(inFlightKey, pending)
  return pending
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { user } = await validateUserSession(request)

  const params = parseQueryParams(request.url)
  const limit = parseInt(params.limit || '20')
  const since = params.since || null

  const result = await getNotificationsWithCache(user.id, limit, since)

  if (!result.success) {
    return errorResponse('Profile not found', 404)
  }

  return successResponse(result)
})
