import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'

type UsersListPayload = {
  users: unknown[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const USERS_LIST_CACHE_TTL_MS = 15000
const MAX_USERS_LIST_CACHE_ENTRIES = 100

const usersListCache = new Map<string, CacheEntry<UsersListPayload>>()
const inflightUsersListRequests = new Map<string, Promise<UsersListPayload>>()

function parseNumberParam(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}

function getCacheKey(parts: Record<string, string | number | null | undefined>): string {
  return JSON.stringify(parts)
}

function getCachedUsersList(cacheKey: string): UsersListPayload | null {
  const now = Date.now()
  const entry = usersListCache.get(cacheKey)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    usersListCache.delete(cacheKey)
    return null
  }
  return entry.value
}

function setCachedUsersList(cacheKey: string, value: UsersListPayload): void {
  const now = Date.now()
  usersListCache.set(cacheKey, { value, expiresAt: now + USERS_LIST_CACHE_TTL_MS })

  if (usersListCache.size <= MAX_USERS_LIST_CACHE_ENTRIES) return

  for (const [key, entry] of usersListCache) {
    if (entry.expiresAt <= now) {
      usersListCache.delete(key)
    }
    if (usersListCache.size <= MAX_USERS_LIST_CACHE_ENTRIES) {
      return
    }
  }

  const oldestKey = usersListCache.keys().next().value
  if (typeof oldestKey === 'string') {
    usersListCache.delete(oldestKey)
  }
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request)
    const { searchParams } = new URL(request.url)

    const page = parseNumberParam(searchParams.get('page'), 1, 1, 100000)
    const limit = parseNumberParam(searchParams.get('limit'), 10, 1, 100)
    const offset = (page - 1) * limit
    const search = searchParams.get('search')
    const status = searchParams.get('status')

    const cacheKey = getCacheKey({ page, limit, search, status })
    const cached = getCachedUsersList(cacheKey)

    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    const inFlight = inflightUsersListRequests.get(cacheKey)
    if (inFlight) {
      const payload = await inFlight
      return NextResponse.json({ success: true, data: payload })
    }

    const requestPromise = (async (): Promise<UsersListPayload> => {
      let query = supabase.from('profiles').select('*', { count: 'exact' })

      if (search) {
        const safeSearch = search.replace(/[%(),]/g, ' ')
        query = query.or(`email.ilike.%${safeSearch}%,full_name.ilike.%${safeSearch}%`)
      }

      if (status && status !== 'all') {
        query = query.eq('subscription_status', status)
      }

      const { data: users, error, count } = await query
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)

      if (error) throw error

      const payload: UsersListPayload = {
        users: users || [],
        pagination: {
          page,
          limit,
          total: count || 0,
          totalPages: Math.ceil((count || 0) / limit)
        }
      }

      setCachedUsersList(cacheKey, payload)
      return payload
    })()

    inflightUsersListRequests.set(cacheKey, requestPromise)
    const payload = await requestPromise.finally(() => inflightUsersListRequests.delete(cacheKey))

    return NextResponse.json({
      success: true,
      data: payload
    })
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    logger.error('Users API error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
