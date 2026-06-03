import { NextRequest, NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type ChangePlanBody = {
  userId?: unknown
  planSlug?: unknown
}

type ProfileIdentityRow = {
  id: string
  email: string | null
  user_id: string | null
}

type SubscriptionPlanRow = {
  id: string
  name: string
  slug: string
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const PROFILE_CACHE_TTL_MS = 30000
const PLAN_CACHE_TTL_MS = 300000
const MAX_PROFILE_CACHE_ENTRIES = 300
const MAX_PLAN_CACHE_ENTRIES = 50

const profileCache = new Map<string, CacheEntry<ProfileIdentityRow>>()
const planCache = new Map<string, CacheEntry<SubscriptionPlanRow>>()

function toObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  return value as Record<string, unknown>
}

function parseRequestBody(value: unknown): ChangePlanBody {
  const body = toObject(value) as ChangePlanBody
  return {
    userId: body.userId,
    planSlug: body.planSlug
  }
}

function readFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const now = Date.now()
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    cache.delete(key)
    return null
  }
  return entry.value
}

function writeToCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
  maxEntries: number
): void {
  const now = Date.now()
  cache.set(key, { value, expiresAt: now + ttlMs })

  if (cache.size <= maxEntries) return

  for (const [entryKey, entry] of cache) {
    if (entry.expiresAt <= now) {
      cache.delete(entryKey)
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

function normalizePlanSlug(planSlug: string): string {
  if (planSlug === 'basic') return 'basic_monthly'
  if (planSlug === 'pro') return 'pro_monthly'
  return planSlug
}

async function resolveProfileByUserIdentifier(
  supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
  userId: string
): Promise<{ profile: ProfileIdentityRow | null; error: unknown }> {
  const cached = readFromCache(profileCache, userId)
  if (cached) {
    return { profile: cached, error: null }
  }

  let { data: profile, error } = await supabase
    .from('profiles')
    .select('id, email, user_id')
    .eq('user_id', userId)
    .maybeSingle()

  if (!profile) {
    const byIdResult = await supabase
      .from('profiles')
      .select('id, email, user_id')
      .eq('id', userId)
      .maybeSingle()

    if (byIdResult.data) {
      profile = byIdResult.data
      error = null
    }
  }

  if (profile) {
    const typedProfile = profile as ProfileIdentityRow
    writeToCache(profileCache, userId, typedProfile, PROFILE_CACHE_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
    writeToCache(profileCache, typedProfile.id, typedProfile, PROFILE_CACHE_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
    if (typedProfile.user_id) {
      writeToCache(profileCache, typedProfile.user_id, typedProfile, PROFILE_CACHE_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
    }
    return { profile: typedProfile, error }
  }

  return { profile: null, error }
}

async function getPlanBySlug(
  supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
  planSlug: string
): Promise<{ plan: SubscriptionPlanRow | null; error: unknown }> {
  const cached = readFromCache(planCache, planSlug)
  if (cached) {
    return { plan: cached, error: null }
  }

  const { data: plan, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('slug', planSlug)
    .eq('is_active', true)
    .maybeSingle()

  if (!plan) {
    return { plan: null, error }
  }

  const typedPlan = plan as SubscriptionPlanRow
  writeToCache(planCache, planSlug, typedPlan, PLAN_CACHE_TTL_MS, MAX_PLAN_CACHE_ENTRIES)
  return { plan: typedPlan, error }
}

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request)

    const body = parseRequestBody(await request.json())
    const { userId: rawUserId, planSlug: rawPlanSlug } = body

    if (!rawUserId || !rawPlanSlug) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    if (typeof rawPlanSlug !== 'string' || !rawPlanSlug.trim()) {
      return NextResponse.json({ success: false, error: 'Invalid plan' }, { status: 400 })
    }

    const userId = String(rawUserId)
    const planSlug = rawPlanSlug

    logger.dev('[ChangePlan] Request data:', { userId, planSlug })

    logger.dev('[ChangePlan] Looking up profile for userId:', userId)
    const { profile, error: profileError } = await resolveProfileByUserIdentifier(supabase, userId)
    const profileId = profile?.id

    if (profileError || !profile || !profileId) {
      logger.error('[ChangePlan] Profile not found:', profileError)
      return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 404 })
    }

    logger.dev('[ChangePlan] Profile found:', { profileId, email: profile.email })

    if (planSlug === 'free') {
      logger.dev('[ChangePlan] Downgrading to Free plan...')

      const nowIso = new Date().toISOString()
      await Promise.all([
        supabase
          .from('user_subscriptions')
          .update({
            status: 'canceled',
            updated_at: nowIso
          })
          .eq('user_id', profileId),
        supabase
          .from('profiles')
          .update({
            subscription_plan: 'free',
            subscription_status: 'active',
            subscription_expires_at: null,
            updated_at: nowIso
          })
          .eq('id', profileId)
      ])

      logger.dev('[ChangePlan] User downgraded to Free plan')
      return NextResponse.json({
        success: true,
        message: 'User downgraded to Free plan successfully',
        plan: 'free'
      })
    }

    const fullPlanSlug = normalizePlanSlug(planSlug)
    logger.dev('[ChangePlan] Looking for plan:', fullPlanSlug)

    const { plan, error: planError } = await getPlanBySlug(supabase, fullPlanSlug)

    if (planError || !plan) {
      logger.error('[ChangePlan] Plan not found:', planError)
      return NextResponse.json({ success: false, error: 'Plan not found' }, { status: 404 })
    }

    logger.dev('[ChangePlan] Plan found:', plan.name)

    const now = new Date()
    const endDate = new Date(now)
    const isYearly = fullPlanSlug.includes('yearly')
    if (isYearly) {
      endDate.setFullYear(endDate.getFullYear() + 1)
    } else {
      endDate.setMonth(endDate.getMonth() + 1)
    }

    logger.dev('[ChangePlan] Subscription period:', isYearly ? '1 year' : '1 month', 'until', endDate.toISOString())

    const { data: existingSubs } = await supabase
      .from('user_subscriptions')
      .select('id')
      .eq('user_id', profileId)
      .maybeSingle()

    logger.dev('[ChangePlan] Existing subscription:', existingSubs)

    if (existingSubs) {
      logger.dev('[ChangePlan] Updating existing subscription...')
      const { error: updateError } = await supabase
        .from('user_subscriptions')
        .update({
          plan_id: plan.id,
          current_period_start: now.toISOString(),
          current_period_end: endDate.toISOString(),
          next_billing_date: endDate.toISOString(),
          status: 'active',
          is_trial: false,
          trial_ends_at: null,
          converted_from_trial: true,
          updated_at: now.toISOString()
        })
        .eq('user_id', profileId)

      if (updateError) {
        logger.error('Error updating subscription:', updateError)
        return NextResponse.json({ success: false, error: 'Failed to update subscription' }, { status: 500 })
      }
    } else {
      logger.dev('[ChangePlan] Creating new subscription...')
      const { error: createError } = await supabase.from('user_subscriptions').insert({
        user_id: profileId,
        plan_id: plan.id,
        status: 'active',
        current_period_start: now.toISOString(),
        current_period_end: endDate.toISOString(),
        is_trial: false,
        trial_started_at: null,
        trial_ends_at: null,
        converted_from_trial: false,
        next_billing_date: endDate.toISOString(),
        payment_gateway_subscription_id: `ADMIN_${Date.now()}`,
        last_payment_attempt: now.toISOString(),
        payment_failure_count: 0,
        auto_renew: true
      })

      if (createError) {
        logger.error('Error creating subscription:', createError)
        return NextResponse.json({ success: false, error: 'Failed to create subscription' }, { status: 500 })
      }
    }

    const shortPlanName = fullPlanSlug.includes('pro') ? 'pro' : 'basic'

    logger.dev('[ChangePlan] Updating profile subscription info...')
    const { error: profileUpdateError } = await supabase
      .from('profiles')
      .update({
        subscription_plan: shortPlanName,
        subscription_status: 'active',
        subscription_expires_at: endDate.toISOString(),
        updated_at: now.toISOString()
      })
      .eq('id', profileId)

    if (profileUpdateError) {
      logger.error('[ChangePlan] Profile update error:', profileUpdateError)
    } else {
      logger.dev('[ChangePlan] Profile updated successfully')
    }

    logger.dev('[ChangePlan] Plan change completed successfully')
    return NextResponse.json({
      success: true,
      message: `User plan changed to ${planSlug} successfully`,
      plan: planSlug
    })
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    logger.error('Error in change-plan:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
