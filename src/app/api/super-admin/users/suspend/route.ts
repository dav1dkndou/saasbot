import { NextRequest, NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type SuspendRequestBody = {
  userId?: unknown
  action?: unknown
}

type ProfileRow = {
  id: string
  user_id: string
  email: string | null
  full_name: string | null
  subscription_status: string | null
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const PROFILE_CACHE_TTL_MS = 30000
const MAX_PROFILE_CACHE_ENTRIES = 300
const profileCache = new Map<string, CacheEntry<ProfileRow>>()

function getCachedProfile(key: string): ProfileRow | null {
  const now = Date.now()
  const entry = profileCache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    profileCache.delete(key)
    return null
  }
  return entry.value
}

function setCachedProfile(key: string, profile: ProfileRow): void {
  const now = Date.now()
  profileCache.set(key, { value: profile, expiresAt: now + PROFILE_CACHE_TTL_MS })

  if (profileCache.size <= MAX_PROFILE_CACHE_ENTRIES) return

  for (const [cacheKey, entry] of profileCache) {
    if (entry.expiresAt <= now) {
      profileCache.delete(cacheKey)
    }
    if (profileCache.size <= MAX_PROFILE_CACHE_ENTRIES) {
      break
    }
  }

  if (profileCache.size <= MAX_PROFILE_CACHE_ENTRIES) return

  const oldestKey = profileCache.keys().next().value
  if (typeof oldestKey === 'string') {
    profileCache.delete(oldestKey)
  }
}

function parseRequestBody(value: unknown): { userId: string; action: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const body = value as SuspendRequestBody
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const actionRaw = typeof body.action === 'string' ? body.action : ''

  if (!userId || !actionRaw) {
    return null
  }

  return { userId, action: actionRaw }
}

async function findProfile(
  supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
  userId: string
): Promise<{ profile: ProfileRow | null; profileError: unknown }> {
  const cached = getCachedProfile(userId)
  if (cached) {
    return { profile: cached, profileError: null }
  }

  const { data: profileByUserId } = await supabase
    .from('profiles')
    .select('id, user_id, email, full_name, subscription_status')
    .eq('user_id', userId)
    .maybeSingle()

  if (profileByUserId) {
    const profile = profileByUserId as ProfileRow
    setCachedProfile(userId, profile)
    setCachedProfile(profile.id, profile)
    setCachedProfile(profile.user_id, profile)
    return { profile, profileError: null }
  }

  const { data: profileById, error: profileIdError } = await supabase
    .from('profiles')
    .select('id, user_id, email, full_name, subscription_status')
    .eq('id', userId)
    .maybeSingle()

  if (!profileById) {
    return { profile: null, profileError: profileIdError }
  }

  const profile = profileById as ProfileRow
  setCachedProfile(userId, profile)
  setCachedProfile(profile.id, profile)
  setCachedProfile(profile.user_id, profile)
  return { profile, profileError: null }
}

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv: supabase, session: sessionData } = await assertSuperAdmin(request)

    const parsed = parseRequestBody(await request.json())
    if (!parsed) {
      return NextResponse.json({ success: false, error: 'Missing required fields: userId, action' }, { status: 400 })
    }

    const { userId, action } = parsed

    if (action !== 'suspend' && action !== 'unsuspend') {
      return NextResponse.json({ success: false, error: 'Invalid action. Must be suspend or unsuspend' }, { status: 400 })
    }

    logger.dev('[SuspendUser] Request data:', { userId, action })

    const { profile, profileError } = await findProfile(supabase, userId)

    if (profileError || !profile) {
      logger.error('Error fetching user profile:', profileError)
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    logger.dev('[SuspendUser] Found profile:', {
      profileId: profile.id,
      userId: profile.user_id,
      email: profile.email,
      currentStatus: profile.subscription_status
    })

    const newStatus = action === 'suspend' ? 'suspended' : 'active'
    const nowIso = new Date().toISOString()

    logger.dev(`[SuspendUser] ${action}ing user...`)

    const { error: updateProfileError } = await supabase
      .from('profiles')
      .update({
        subscription_status: newStatus,
        updated_at: nowIso
      })
      .eq('id', profile.id)

    if (updateProfileError) {
      logger.error('Error updating profile status:', updateProfileError)
      return NextResponse.json({ success: false, error: 'Failed to update user status' }, { status: 500 })
    }

    setCachedProfile(profile.id, { ...profile, subscription_status: newStatus })
    setCachedProfile(profile.user_id, { ...profile, subscription_status: newStatus })

    const { error: updateSubscriptionError } = await supabase
      .from('user_subscriptions')
      .update({
        status: newStatus,
        updated_at: nowIso
      })
      .eq('user_id', profile.id)

    if (updateSubscriptionError) {
      logger.error('Error updating subscription status:', updateSubscriptionError)
      logger.dev('[SuspendUser] Failed to update user_subscriptions, but profile updated successfully')
    } else {
      logger.dev('[SuspendUser] Both profiles and user_subscriptions updated successfully')
    }

    if (action === 'suspend') {
      try {
        logger.dev('[SuspendUser] Invalidating user sessions...')

        const { data: authUser, error: authError } = await supabase.auth.admin.getUserById(profile.user_id)

        if (authError) {
          logger.error('Error getting auth user:', authError)
        } else if (authUser.user) {
          const { error: signOutError } = await supabase.auth.admin.signOut(profile.user_id, 'global')

          if (signOutError) {
            logger.error('Error signing out user:', signOutError)
          } else {
            logger.dev('[SuspendUser] User sessions invalidated successfully')
          }
        }
      } catch (sessionError) {
        logger.error('Error invalidating sessions:', sessionError)
      }
    }

    try {
      await supabase.from('activity_logs').insert({
        user_id: sessionData.userId,
        action: action === 'suspend' ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
        resource_type: 'USER',
        resource_id: profile.id,
        description: `User ${profile.email} ${action}ed by super admin`,
        metadata: {
          target_profile_id: profile.id,
          target_user_id: profile.user_id,
          target_user_email: profile.email,
          admin_email: sessionData.email,
          previous_status: profile.subscription_status,
          new_status: newStatus
        }
      })
    } catch (logError) {
      logger.error('Error logging activity:', logError)
    }

    logger.dev(`[SuspendUser] User ${action}ed successfully`)

    return NextResponse.json({
      success: true,
      message: `User ${action}ed successfully`,
      data: {
        profileId: profile.id,
        userId: profile.user_id,
        email: profile.email,
        action,
        newStatus
      }
    })
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    logger.error('Error in suspend user endpoint:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
