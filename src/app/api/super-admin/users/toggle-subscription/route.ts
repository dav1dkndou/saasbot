import { NextRequest, NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type ToggleSubscriptionRequest = {
  userId?: unknown
  action?: unknown
}

type ProfileRow = {
  id: string
  email: string | null
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const PROFILE_CACHE_TTL_MS = 30000
const MAX_PROFILE_CACHE_ENTRIES = 300
const profileCache = new Map<string, CacheEntry<ProfileRow>>()

function toObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  return value as Record<string, unknown>
}

function parseBody(value: unknown): { userId: string; action: string } | null {
  const body = toObject(value) as ToggleSubscriptionRequest
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const action = typeof body.action === 'string' ? body.action : ''
  if (!userId || !action) return null
  return { userId, action }
}

function readCachedProfile(profileId: string): ProfileRow | null {
  const now = Date.now()
  const entry = profileCache.get(profileId)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    profileCache.delete(profileId)
    return null
  }
  return entry.value
}

function writeCachedProfile(profileId: string, profile: ProfileRow): void {
  const now = Date.now()
  profileCache.set(profileId, { value: profile, expiresAt: now + PROFILE_CACHE_TTL_MS })

  if (profileCache.size <= MAX_PROFILE_CACHE_ENTRIES) return

  for (const [key, entry] of profileCache) {
    if (entry.expiresAt <= now) {
      profileCache.delete(key)
    }
    if (profileCache.size <= MAX_PROFILE_CACHE_ENTRIES) {
      return
    }
  }

  const oldestKey = profileCache.keys().next().value
  if (typeof oldestKey === 'string') {
    profileCache.delete(oldestKey)
  }
}

async function resolveProfile(
  supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
  profileId: string
): Promise<{ profile: ProfileRow | null; error: unknown }> {
  const cached = readCachedProfile(profileId)
  if (cached) {
    return { profile: cached, error: null }
  }

  const { data, error } = await supabase.from('profiles').select('id, email').eq('id', profileId).single()

  if (!data) {
    return { profile: null, error }
  }

  const profile = data as ProfileRow
  writeCachedProfile(profileId, profile)
  return { profile, error: null }
}

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request)

    const parsedBody = parseBody(await request.json())
    if (!parsedBody) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const { userId, action } = parsedBody

    logger.dev('[ToggleSubscription] Request data:', { userId, action })

    if (!['activate', 'suspend'].includes(action)) {
      return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 })
    }

    const profileId = userId
    logger.dev('[ToggleSubscription] Using profile ID:', profileId)

    const { profile, error: profileError } = await resolveProfile(supabase, profileId)

    if (profileError || !profile) {
      logger.error('[ToggleSubscription] Profile not found:', profileError)
      return NextResponse.json({ success: false, error: 'User profile not found' }, { status: 404 })
    }

    const newStatus = action === 'activate' ? 'active' : 'suspended'
    const nowIso = new Date().toISOString()

    logger.dev(`[ToggleSubscription] ${action}ing subscription...`)
    const { error: subscriptionError } = await supabase
      .from('user_subscriptions')
      .update({
        status: newStatus,
        updated_at: nowIso
      })
      .eq('user_id', profileId)

    if (subscriptionError) {
      logger.error('Error updating subscription:', subscriptionError)
      return NextResponse.json({ success: false, error: 'Failed to update subscription' }, { status: 500 })
    }

    logger.dev('[ToggleSubscription] Updating profile status...')
    const { error: profileUpdateError } = await supabase
      .from('profiles')
      .update({
        subscription_status: newStatus,
        updated_at: nowIso
      })
      .eq('id', profileId)

    if (profileUpdateError) {
      logger.error('[ToggleSubscription] Profile update error:', profileUpdateError)
    } else {
      logger.dev('[ToggleSubscription] Profile updated successfully')
    }

    writeCachedProfile(profileId, profile)

    logger.dev(`[ToggleSubscription] Subscription ${action}d successfully`)
    return NextResponse.json({
      success: true,
      message: `User subscription ${action}d successfully`,
      status: newStatus
    })
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    logger.error('Error in toggle-subscription:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
