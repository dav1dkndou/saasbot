import { NextRequest, NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type SubscriptionPlanRow = {
  id: string
  name: string | null
  slug: string | null
  price: number | null
}

type UserSubscriptionRow = {
  id: string
  status: string | null
  is_trial: boolean | null
  trial_started_at: string | null
  trial_ends_at: string | null
  current_period_start: string | null
  current_period_end: string | null
  subscription_plans: SubscriptionPlanRow | SubscriptionPlanRow[] | null
}

type ProfileRow = {
  id: string
  user_id: string | null
  email: string | null
  full_name: string | null
  subscription_plan: string | null
  subscription_status: string | null
  subscription_expires_at: string | null
  balance: number | null
  total_spent: number | null
  created_at: string
  updated_at: string
  user_subscriptions: UserSubscriptionRow[] | null
}

type TransformedUser = {
  id: string
  user_id: string | null
  email: string | null
  full_name: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
  balance: number
  total_spent: number
  created_at: string
  updated_at: string
  has_active_subscription: boolean
  is_trial: boolean
  trial_ends_at: string | null | undefined
  current_period_end: string | null | undefined
  plan_name: string
  plan_slug: string
  plan_price: number
  is_new_user: boolean
  days_since_registration: number
}

type UsersRouteSuccessResponse = {
  success: true
  users: TransformedUser[]
  total: number
  message?: string
  stats?: {
    total_users: number
    new_users_24h: number
    users_with_subscriptions: number
    trial_users: number
    free_users: number
    basic_users: number
    pro_users: number
    plan_breakdown: Record<string, number>
  }
  new_users?: TransformedUser[]
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const USERS_CACHE_KEY = 'all_users_v1'
const USERS_CACHE_TTL_MS = 15000
const usersCache = new Map<string, CacheEntry<UsersRouteSuccessResponse>>()
const inflightUsersRequests = new Map<string, Promise<UsersRouteSuccessResponse>>()

function toArray<T>(value: T[] | T | null | undefined): T[] {
  if (Array.isArray(value)) return value
  if (value == null) return []
  return [value]
}

function getSubscriptionPlan(subscription: UserSubscriptionRow | undefined): SubscriptionPlanRow | null {
  if (!subscription) return null
  const plan = subscription.subscription_plans
  if (Array.isArray(plan)) {
    return plan[0] || null
  }
  return plan || null
}

function getCachedUsers(cacheKey: string): UsersRouteSuccessResponse | null {
  const now = Date.now()
  const entry = usersCache.get(cacheKey)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    usersCache.delete(cacheKey)
    return null
  }
  return entry.value
}

function setCachedUsers(cacheKey: string, value: UsersRouteSuccessResponse): void {
  usersCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + USERS_CACHE_TTL_MS
  })
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request)

    const cached = getCachedUsers(USERS_CACHE_KEY)
    if (cached) {
      return NextResponse.json(cached)
    }

    const inflight = inflightUsersRequests.get(USERS_CACHE_KEY)
    if (inflight) {
      const payload = await inflight
      return NextResponse.json(payload)
    }

    const fetchPromise = (async (): Promise<UsersRouteSuccessResponse> => {
      logger.dev('[SuperAdmin Users API] Fetching all users including new registrations...')

      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select(
          `
          id,
          user_id,
          email,
          full_name,
          subscription_plan,
          subscription_status,
          subscription_expires_at,
          balance,
          total_spent,
          created_at,
          updated_at,
          user_subscriptions(
            id,
            status,
            is_trial,
            trial_started_at,
            trial_ends_at,
            current_period_start,
            current_period_end,
            subscription_plans(
              id,
              name,
              slug,
              price
            )
          )
        `
        )
        .order('created_at', { ascending: false })

      if (profilesError) {
        throw profilesError
      }

      const typedProfiles = (profiles || []) as ProfileRow[]

      if (typedProfiles.length === 0) {
        const emptyPayload: UsersRouteSuccessResponse = {
          success: true,
          users: [],
          total: 0,
          message: 'No users found'
        }
        setCachedUsers(USERS_CACHE_KEY, emptyPayload)
        return emptyPayload
      }

      logger.dev(`[SuperAdmin Users API] Found ${typedProfiles.length} users`)

      const nowMs = Date.now()
      const newUserCutoff = nowMs - 24 * 60 * 60 * 1000

      const transformedUsers: TransformedUser[] = typedProfiles.map((profile) => {
        const activeSubscription = toArray(profile.user_subscriptions).find((sub) => sub.status === 'active')
        const plan = getSubscriptionPlan(activeSubscription)
        const createdAtMs = new Date(profile.created_at).getTime()
        const planSlug = plan?.slug || 'free'

        return {
          id: profile.id,
          user_id: profile.user_id,
          email: profile.email,
          full_name: profile.full_name || 'No Name',
          subscription_plan: profile.subscription_plan || 'free',
          subscription_status: profile.subscription_status || 'active',
          subscription_expires_at: profile.subscription_expires_at,
          balance: profile.balance || 0,
          total_spent: profile.total_spent || 0,
          created_at: profile.created_at,
          updated_at: profile.updated_at,
          has_active_subscription: Boolean(activeSubscription),
          is_trial: activeSubscription?.is_trial || false,
          trial_ends_at: activeSubscription?.trial_ends_at,
          current_period_end: activeSubscription?.current_period_end,
          plan_name: plan?.name || 'Free Plan',
          plan_slug: planSlug,
          plan_price: plan?.price || 0,
          is_new_user: createdAtMs > newUserCutoff,
          days_since_registration: Math.floor((nowMs - createdAtMs) / (1000 * 60 * 60 * 24))
        }
      })

      const newUsers = transformedUsers.filter((user) => user.is_new_user)
      const planBreakdown = transformedUsers.reduce<Record<string, number>>((acc, user) => {
        const key = user.plan_slug || 'free'
        acc[key] = (acc[key] || 0) + 1
        return acc
      }, {})

      const usersWithSubscriptions = transformedUsers.filter((u) => u.has_active_subscription).length
      const trialUsers = transformedUsers.filter((u) => u.is_trial).length
      const freeUsers = transformedUsers.filter((u) => u.plan_slug === 'free').length
      const basicUsers = transformedUsers.filter((u) => u.plan_slug === 'basic' || u.plan_slug.startsWith('basic_')).length
      const proUsers = transformedUsers.filter((u) => u.plan_slug === 'pro' || u.plan_slug.startsWith('pro_')).length

      logger.dev('[SuperAdmin Users API] Stats:', {
        total_users: transformedUsers.length,
        new_users_24h: newUsers.length,
        users_with_subscriptions: usersWithSubscriptions,
        trial_users: trialUsers
      })

      const payload: UsersRouteSuccessResponse = {
        success: true,
        users: transformedUsers,
        total: transformedUsers.length,
        stats: {
          total_users: transformedUsers.length,
          new_users_24h: newUsers.length,
          users_with_subscriptions: usersWithSubscriptions,
          trial_users: trialUsers,
          free_users: freeUsers,
          basic_users: basicUsers,
          pro_users: proUsers,
          plan_breakdown: planBreakdown
        },
        new_users: newUsers
      }

      setCachedUsers(USERS_CACHE_KEY, payload)
      return payload
    })()

    inflightUsersRequests.set(USERS_CACHE_KEY, fetchPromise)
    const payload = await fetchPromise.finally(() => inflightUsersRequests.delete(USERS_CACHE_KEY))

    return NextResponse.json(payload)
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const message = error instanceof Error ? error.message : 'Unknown error'
    logger.error('[SuperAdmin Users API] Unexpected error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
        details: message
      },
      { status: 500 }
    )
  }
}
