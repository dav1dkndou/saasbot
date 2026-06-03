import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server'
import { createRouteHandlerSupabase } from '@/lib/supabase'
import { serverCache } from '@/lib/server-cache'
import { CacheKeys, CACHE_TTL } from '@/lib/cache-keys'
import {
  withErrorHandler,
  successResponse,
  errorResponse,
  AuthenticationError,
  AuthorizationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteHandlerSupabase = Awaited<ReturnType<typeof createRouteHandlerSupabase>>

const SESSION_REFRESH_THRESHOLD_SECONDS = 300
const heartbeatInFlight = new Map<string, Promise<HeartbeatData | null>>()

interface HeartbeatData {
  user: {
    id: string
    email: string
    subscription_status: string
  }
  session: {
    expires_at: number
    time_until_expiry: number
  }
  refreshed: boolean
  timestamp: string
}

function getHeartbeatCacheKey(userId: string): string {
  return `${CacheKeys.profile(userId)}:heartbeat`
}

function getSessionTiming(expiresAt?: number | null): { now: number; expiresAt: number; timeUntilExpiry: number; willExpireSoon: boolean } {
  const now = Math.floor(Date.now() / 1000)
  const safeExpiresAt = expiresAt || 0
  const timeUntilExpiry = safeExpiresAt - now
  return {
    now,
    expiresAt: safeExpiresAt,
    timeUntilExpiry,
    willExpireSoon: timeUntilExpiry < SESSION_REFRESH_THRESHOLD_SECONDS,
  }
}

async function fetchProfile(supabase: RouteHandlerSupabase, userId: string) {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, subscription_status, email')
    .eq('user_id', userId)
    .single()

  if (profileError) {
    logger.error('[Heartbeat] Profile error:', profileError.message)
    return null
  }

  if (profile.subscription_status === 'suspended') {
    throw new AuthorizationError('Your account has been suspended')
  }

  return profile
}

async function buildHeartbeatData(
  supabase: RouteHandlerSupabase,
  userId: string,
  expiresAt: number,
  timeUntilExpiry: number,
  refreshed: boolean
): Promise<HeartbeatData | null> {
  const profile = await fetchProfile(supabase, userId)
  if (!profile) {
    return null
  }

  return {
    user: {
      id: userId,
      email: profile.email,
      subscription_status: profile.subscription_status,
    },
    session: {
      expires_at: expiresAt,
      time_until_expiry: timeUntilExpiry,
    },
    refreshed,
    timestamp: new Date().toISOString(),
  }
}

async function getFreshHeartbeatData(
  supabase: RouteHandlerSupabase,
  cacheKey: string,
  userId: string,
  expiresAt: number,
  timeUntilExpiry: number,
  refreshed: boolean
): Promise<HeartbeatData | null> {
  const inFlight = heartbeatInFlight.get(cacheKey)
  if (inFlight) {
    return inFlight
  }

  const request = buildHeartbeatData(supabase, userId, expiresAt, timeUntilExpiry, refreshed)
    .then(async (heartbeatData) => {
      if (heartbeatData) {
        await serverCache.set(cacheKey, heartbeatData, { ttl: CACHE_TTL.HEARTBEAT })
      }
      return heartbeatData
    })
    .finally(() => {
      heartbeatInFlight.delete(cacheKey)
    })

  heartbeatInFlight.set(cacheKey, request)
  return request
}

export const POST = withErrorHandler(async (_request: NextRequest) => {
  const supabase = await createRouteHandlerSupabase()

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession()

  if (sessionError) {
    logger.error('[Heartbeat] Session error:', sessionError.message)
    throw new AuthenticationError(sessionError.message)
  }

  if (!session) {
    throw new AuthenticationError('No active session found')
  }

  const cacheKey = getHeartbeatCacheKey(session.user.id)
  const sessionTiming = getSessionTiming(session.expires_at)

  let refreshed = false

  if (sessionTiming.willExpireSoon) {
    logger.dev('[Heartbeat] Session expires soon, attempting refresh...')
    const { error: refreshError } = await supabase.auth.refreshSession()

    if (refreshError) {
      logger.error('[Heartbeat] Session refresh failed:', refreshError.message)
      throw new AuthenticationError(refreshError.message)
    }

    refreshed = true
    await serverCache.delete(cacheKey)
  }

  if (!refreshed) {
    const cached = await serverCache.get<HeartbeatData>(cacheKey)
    if (cached) {
      return successResponse({
        message: 'Session is healthy',
        data: cached,
        cached: true,
      })
    }
  }

  const heartbeatData = await getFreshHeartbeatData(
    supabase,
    cacheKey,
    session.user.id,
    sessionTiming.expiresAt,
    sessionTiming.timeUntilExpiry,
    refreshed
  )

  if (!heartbeatData) {
    return errorResponse('Profile not found', 404)
  }

  return successResponse({
    message: 'Session is healthy',
    data: heartbeatData,
    cached: false,
  })
})

export const GET = POST
