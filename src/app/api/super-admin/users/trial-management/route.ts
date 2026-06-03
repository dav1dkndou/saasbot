import { NextRequest, NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { startTrialSubscription } from '@/lib/subscription'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type TrialManagementBody = {
  userId?: unknown
  action?: unknown
  planSlug?: unknown
}

type ProfileRow = {
  id: string
  user_id: string
  email: string | null
}

type ActivePlanRow = {
  slug: string
}

type ActiveSubscriptionRow = {
  id: string
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const PROFILE_CACHE_TTL_MS = 30000
const PLAN_CACHE_TTL_MS = 300000
const MAX_PROFILE_CACHE_ENTRIES = 400
const MAX_PLAN_CACHE_ENTRIES = 100

const profileCache = new Map<string, CacheEntry<ProfileRow>>()
const planCache = new Map<string, CacheEntry<ActivePlanRow>>()

function toObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  return value as Record<string, unknown>
}

function parseBody(value: unknown): { userId: string; action: string; planSlug: string | null } | null {
  const body = toObject(value) as TrialManagementBody
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const action = typeof body.action === 'string' ? body.action : ''
  const planSlug = typeof body.planSlug === 'string' ? body.planSlug : null

  if (!userId || !action) return null

  return { userId, action, planSlug }
}

function normalizePlanSlug(planSlug: string): string {
  if (planSlug === 'basic') return 'basic_monthly'
  if (planSlug === 'pro') return 'pro_monthly'
  return planSlug
}

function getCachedValue<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const now = Date.now()
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    cache.delete(key)
    return null
  }
  return entry.value
}

function setCachedValue<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
  maxEntries: number
): void {
  const now = Date.now()
  cache.set(key, { value, expiresAt: now + ttlMs })

  if (cache.size <= maxEntries) return

  for (const [cacheKey, entry] of cache) {
    if (entry.expiresAt <= now) {
      cache.delete(cacheKey)
    }
    if (cache.size <= maxEntries) {
      return
    }
  }

  const oldestKey = cache.keys().next().value
  if (typeof oldestKey === 'string') {
    cache.delete(oldestKey)
  }
}

async function resolveProfile(
  supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
  userId: string
): Promise<{ profile: ProfileRow | null; profileError: unknown }> {
  const cached = getCachedValue(profileCache, userId)
  if (cached) {
    return { profile: cached, profileError: null }
  }

  let { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, user_id, email')
    .eq('user_id', userId)
    .maybeSingle()

  if (!profile) {
    const byIdResult = await supabase
      .from('profiles')
      .select('id, user_id, email')
      .eq('id', userId)
      .maybeSingle()

    if (byIdResult.data) {
      profile = byIdResult.data
      profileError = null
    } else {
      profileError = byIdResult.error
    }
  }

  if (!profile) {
    return { profile: null, profileError }
  }

  const typedProfile = profile as ProfileRow
  setCachedValue(profileCache, userId, typedProfile, PROFILE_CACHE_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
  setCachedValue(profileCache, typedProfile.id, typedProfile, PROFILE_CACHE_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
  setCachedValue(profileCache, typedProfile.user_id, typedProfile, PROFILE_CACHE_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)

  return { profile: typedProfile, profileError: null }
}

async function resolveActivePlan(
  supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
  planSlug: string
): Promise<ActivePlanRow | null> {
  const cached = getCachedValue(planCache, planSlug)
  if (cached) {
    return cached
  }

  const { data } = await supabase
    .from('subscription_plans')
    .select('slug')
    .eq('slug', planSlug)
    .eq('is_active', true)
    .maybeSingle()

  if (!data) {
    return null
  }

  const plan = data as ActivePlanRow
  setCachedValue(planCache, planSlug, plan, PLAN_CACHE_TTL_MS, MAX_PLAN_CACHE_ENTRIES)
  return plan
}

export async function POST(request: NextRequest) {
  try {
    logger.dev('[Trial Management API] Verifying Super Admin authentication...')
    const { supabaseSrv, user: adminUser } = await assertSuperAdmin(request)
    logger.dev('[Trial Management API] Super Admin authenticated:', adminUser.email)

    const requestBody = await request.json()
    logger.dev('[Trial Management API] Request payload:', requestBody)

    const parsed = parseBody(requestBody)
    const userId = parsed?.userId
    const action = parsed?.action
    const planSlug = parsed?.planSlug

    logger.dev('[Trial Management API] Parsed params:', {
      userId,
      action,
      planSlug,
      hasUserId: Boolean(userId),
      hasAction: Boolean(action)
    })

    if (!userId || !action) {
      logger.error('[Trial Management API] Missing required fields:', { userId: Boolean(userId), action: Boolean(action) })
      return NextResponse.json({ success: false, error: 'Missing required fields: userId, action' }, { status: 400 })
    }

    if (action !== 'activate' && action !== 'deactivate') {
      logger.error('[Trial Management API] Invalid action:', action)
      return NextResponse.json({ success: false, error: 'Invalid action. Must be activate or deactivate' }, { status: 400 })
    }

    logger.dev('[Trial Management API] Looking up profile for userId:', userId)

    const { profile, profileError } = await resolveProfile(supabaseSrv, userId)

    logger.dev('[Trial Management API] Profile lookup result:', {
      profile,
      profileError,
      hasProfile: Boolean(profile)
    })

    if (profileError || !profile) {
      logger.error('[Trial Management API] Profile not found for userId:', userId, profileError)
      return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 404 })
    }

    logger.dev('[Trial Management API] Using profile ID:', profile.id)

    if (action === 'activate') {
      logger.dev('[Trial Management API] Checking existing subscription for profile ID:', profile.id)

      const { data: existingSubscription, error: checkError } = await supabaseSrv
        .from('user_subscriptions')
        .select('id')
        .eq('user_id', profile.id)
        .eq('status', 'active')
        .maybeSingle()

      logger.dev('[Trial Management API] Existing subscription check:', {
        existingSubscription,
        checkError,
        hasExisting: Boolean(existingSubscription)
      })

      if (existingSubscription) {
        logger.dev('[Trial Management API] User already has active subscription:', (existingSubscription as ActiveSubscriptionRow).id)
        return NextResponse.json({ success: false, error: 'User already has active subscription' }, { status: 400 })
      }

      logger.dev('[Trial Management API] Starting trial subscription...')

      try {
        const requestedPlanSlug = typeof planSlug === 'string' && planSlug.trim() ? planSlug.trim() : 'pro_monthly'
        const normalizedPlanSlug = normalizePlanSlug(requestedPlanSlug)

        const validPlan = await resolveActivePlan(supabaseSrv, normalizedPlanSlug)

        if (!validPlan) {
          return NextResponse.json({ success: false, error: `Invalid or inactive plan: ${normalizedPlanSlug}` }, { status: 400 })
        }

        const subscription = await startTrialSubscription(profile.user_id, normalizedPlanSlug)

        const profilePlan = normalizedPlanSlug.includes('pro')
          ? 'pro'
          : normalizedPlanSlug.includes('basic')
            ? 'basic'
            : normalizedPlanSlug

        logger.dev('[Trial Management API] Trial subscription created successfully:', {
          subscriptionId: subscription.id,
          userId: subscription.user_id,
          planId: subscription.plan_id
        })

        const { error: updateProfileError } = await supabaseSrv
          .from('profiles')
          .update({
            subscription_plan: profilePlan,
            subscription_status: 'active',
            subscription_expires_at: subscription.trial_ends_at,
            updated_at: new Date().toISOString()
          })
          .eq('id', profile.id)

        if (updateProfileError) {
          logger.error('[Trial Management API] Error updating profile:', updateProfileError)
        }

        return NextResponse.json({
          success: true,
          subscription,
          message: `Trial ${normalizedPlanSlug} berhasil diaktifkan untuk user! User mendapat akses 7 hari gratis.`
        })
      } catch (subscriptionError) {
        logger.error('[Trial Management API] Error creating trial subscription:', subscriptionError)
        return NextResponse.json(
          { success: false, error: `Failed to create trial subscription: ${subscriptionError instanceof Error ? subscriptionError.message : 'Unknown error'}` },
          { status: 500 }
        )
      }
    }

    const { data: activeTrialSub, error: findError } = await supabaseSrv
      .from('user_subscriptions')
      .select('id')
      .eq('user_id', profile.id)
      .eq('status', 'active')
      .eq('is_trial', true)
      .maybeSingle()

    if (findError || !activeTrialSub) {
      return NextResponse.json({ success: false, error: 'No active trial subscription found for this user' }, { status: 404 })
    }

    const nowIso = new Date().toISOString()
    const { error: cancelError } = await supabaseSrv
      .from('user_subscriptions')
      .update({
        status: 'cancelled',
        cancelled_at: nowIso,
        trial_ends_at: nowIso,
        updated_at: nowIso
      })
      .eq('id', (activeTrialSub as ActiveSubscriptionRow).id)

    if (cancelError) {
      logger.error('Error cancelling trial:', cancelError)
      throw new Error('Failed to cancel trial subscription')
    }

    await supabaseSrv
      .from('profiles')
      .update({
        subscription_status: 'cancelled',
        subscription_expires_at: nowIso,
        updated_at: nowIso
      })
      .eq('id', profile.id)

    return NextResponse.json({
      success: true,
      message: 'Trial berhasil dinonaktifkan. User kehilangan akses premium dan kembali ke akun gratis.'
    })
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    logger.error('[Trial Management API] Error:', error)

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to manage trial subscription',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}
