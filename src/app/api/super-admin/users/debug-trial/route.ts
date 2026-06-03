import { NextRequest, NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type ProfileRow = {
  id: string
  user_id: string
  email: string | null
  full_name: string | null
  subscription_status: string | null
  created_at: string
  updated_at: string
}

type SubscriptionPlanRow = {
  id: string
  name: string | null
  slug: string | null
  price: number | null
  features: unknown
}

type SubscriptionRow = {
  id: string
  status: string | null
  trial_ends_at: string | null
  current_period_start: string | null
  current_period_end: string | null
  subscription_plans: SubscriptionPlanRow | SubscriptionPlanRow[] | null
}

type AuthUserSnapshot = {
  id: string
  email: string | undefined
  created_at: string
  last_sign_in_at: string | null | undefined
  email_confirmed_at: string | null | undefined
}

type DebugRawData = {
  profile: ProfileRow
  subscription: SubscriptionRow | null
  authUser: AuthUserSnapshot | null
  trialHistory: SubscriptionRow[]
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const DEBUG_CACHE_TTL_MS = 15000
const MAX_DEBUG_CACHE_ENTRIES = 200
const debugCache = new Map<string, CacheEntry<DebugRawData>>()

function getCachedDebug(userId: string): DebugRawData | null {
  const now = Date.now()
  const entry = debugCache.get(userId)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    debugCache.delete(userId)
    return null
  }
  return entry.value
}

function setCachedDebug(userId: string, value: DebugRawData): void {
  const now = Date.now()
  debugCache.set(userId, { value, expiresAt: now + DEBUG_CACHE_TTL_MS })

  if (debugCache.size <= MAX_DEBUG_CACHE_ENTRIES) return

  for (const [cacheKey, entry] of debugCache) {
    if (entry.expiresAt <= now) {
      debugCache.delete(cacheKey)
    }
    if (debugCache.size <= MAX_DEBUG_CACHE_ENTRIES) {
      break
    }
  }

  if (debugCache.size <= MAX_DEBUG_CACHE_ENTRIES) return

  const oldestKey = debugCache.keys().next().value
  if (typeof oldestKey === 'string') {
    debugCache.delete(oldestKey)
  }
}

export async function GET(request: NextRequest) {
  try {
    logger.dev('[Debug Trial API] Verifying Super Admin authentication...')
    const { supabaseSrv, user: adminUser } = await assertSuperAdmin(request)
    logger.dev('[Debug Trial API] Super Admin authenticated:', adminUser.email)

    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('userId')

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: 'User ID is required',
          code: 'MISSING_USER_ID'
        },
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        }
      )
    }

    logger.dev('[Debug Trial API] Debugging user:', userId)

    let cachedData = getCachedDebug(userId)

    if (!cachedData) {
      const { data: profile, error: profileError } = await supabaseSrv
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .single()

      if (profileError || !profile) {
        logger.error('[Debug Trial API] Profile error:', profileError)
        return NextResponse.json(
          {
            success: false,
            error: 'User profile not found',
            details: profileError?.message,
            code: 'PROFILE_NOT_FOUND'
          },
          {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
          }
        )
      }

      const [{ data: subscription, error: subscriptionError }, { data: trialHistory, error: historyError }, { data: authUser, error: authError }] = await Promise.all([
        supabaseSrv
          .from('subscriptions')
          .select(
            `
            *,
            subscription_plans (
              id,
              name,
              slug,
              price,
              features
            )
          `
          )
          .eq('profile_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .single(),
        supabaseSrv
          .from('subscriptions')
          .select('*')
          .eq('profile_id', profile.id)
          .not('trial_ends_at', 'is', null)
          .order('created_at', { ascending: false }),
        supabaseSrv.auth.admin.getUserById(userId)
      ])

      if (subscriptionError && subscriptionError.code !== 'PGRST116') {
        logger.error('[Debug Trial API] Subscription error:', subscriptionError)
      }

      if (historyError) {
        logger.warn('[Debug Trial API] Trial history error:', historyError)
      }

      if (authError) {
        logger.warn('[Debug Trial API] Auth user error:', authError)
      }

      cachedData = {
        profile: profile as ProfileRow,
        subscription: subscription ? (subscription as SubscriptionRow) : null,
        authUser: authUser?.user
          ? {
              id: authUser.user.id,
              email: authUser.user.email,
              created_at: authUser.user.created_at,
              last_sign_in_at: authUser.user.last_sign_in_at,
              email_confirmed_at: authUser.user.email_confirmed_at
            }
          : null,
        trialHistory: (trialHistory || []) as SubscriptionRow[]
      }

      setCachedDebug(userId, cachedData)
    }

    const rawData = cachedData
    if (!rawData) {
      throw new Error('Failed to load debug data')
    }

    const now = new Date()
    const trialEndsAt = rawData.subscription?.trial_ends_at || null
    const isTrialActive = trialEndsAt ? new Date(trialEndsAt) > now && rawData.subscription?.status === 'trialing' : false
    const hasActiveSubscription = rawData.subscription?.status === 'active'

    const debugData = {
      profile: {
        id: rawData.profile.id,
        user_id: rawData.profile.user_id,
        email: rawData.profile.email,
        full_name: rawData.profile.full_name,
        subscription_status: rawData.profile.subscription_status,
        created_at: rawData.profile.created_at,
        updated_at: rawData.profile.updated_at
      },
      subscription: rawData.subscription
        ? {
            id: rawData.subscription.id,
            status: rawData.subscription.status,
            trial_ends_at: rawData.subscription.trial_ends_at,
            current_period_start: rawData.subscription.current_period_start,
            current_period_end: rawData.subscription.current_period_end,
            plan: rawData.subscription.subscription_plans
          }
        : null,
      authUser: rawData.authUser
        ? {
            id: rawData.authUser.id,
            email: rawData.authUser.email,
            created_at: rawData.authUser.created_at,
            last_sign_in_at: rawData.authUser.last_sign_in_at,
            email_confirmed_at: rawData.authUser.email_confirmed_at
          }
        : null,
      trialStatus: {
        isTrialActive,
        hasActiveSubscription,
        trialEndsAt: trialEndsAt,
        daysRemaining: trialEndsAt
          ? Math.ceil((new Date(trialEndsAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
          : null
      },
      trialHistory: rawData.trialHistory,
      debugInfo: {
        currentTime: now.toISOString(),
        adminUser: adminUser.email,
        requestUrl: request.url,
        userId: userId
      }
    }

    logger.dev('[Debug Trial API] Debug data collected:', {
      userId,
      email: rawData.profile.email,
      isTrialActive,
      subscriptionStatus: rawData.subscription?.status,
      trialEndsAt: rawData.subscription?.trial_ends_at
    })

    return NextResponse.json(
      {
        success: true,
        data: debugData
      },
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  } catch (error) {
    logger.error('[Debug Trial API] Error:', error)

    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized',
          message: 'Super Admin access required',
          code: 'AUTH_REQUIRED'
        },
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        }
      )
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to debug trial user',
        message: error instanceof Error ? error.message : 'Unknown error',
        code: 'INTERNAL_ERROR'
      },
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  }
}
