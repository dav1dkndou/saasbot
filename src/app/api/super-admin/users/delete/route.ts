import { logger } from '@/lib/logger'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { NextRequest } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'
import { logActivity, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import { createSuccessResponse, ApiErrors, parseRequestBody } from '@/lib/api-response'

type UserProfileRow = {
  user_id: string | null
  email: string | null
  full_name: string | null
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const PROFILE_LOOKUP_TTL_MS = 30000
const ADMIN_PROFILE_TTL_MS = 30000
const MAX_PROFILE_CACHE_ENTRIES = 300
const MAX_ADMIN_CACHE_ENTRIES = 100

const userProfileCache = new Map<string, CacheEntry<UserProfileRow>>()
const adminProfileIdCache = new Map<string, CacheEntry<string>>()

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
      break
    }
  }

  if (cache.size <= maxEntries) return

  const oldestKey = cache.keys().next().value
  if (typeof oldestKey === 'string') {
    cache.delete(oldestKey)
  }
}

async function getUserProfileByProfileId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  userId: string
): Promise<UserProfileRow | null> {
  const cached = getCachedValue(userProfileCache, userId)
  if (cached) return cached

  const { data } = await supabase
    .from('profiles')
    .select('user_id, email, full_name')
    .eq('id', userId)
    .single()

  if (!data) return null

  const profile = data as UserProfileRow
  setCachedValue(userProfileCache, userId, profile, PROFILE_LOOKUP_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
  if (profile.user_id) {
    setCachedValue(userProfileCache, profile.user_id, profile, PROFILE_LOOKUP_TTL_MS, MAX_PROFILE_CACHE_ENTRIES)
  }
  return profile
}

async function getAdminProfileId(
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  adminUserId: string
): Promise<string | null> {
  const cached = getCachedValue(adminProfileIdCache, adminUserId)
  if (cached) return cached

  const { data } = await supabase.from('profiles').select('id').eq('user_id', adminUserId).single()
  if (!data?.id) return null

  const profileId = String(data.id)
  setCachedValue(adminProfileIdCache, adminUserId, profileId, ADMIN_PROFILE_TTL_MS, MAX_ADMIN_CACHE_ENTRIES)
  return profileId
}

function invalidateUserProfileCache(userId: string, authUserId: string | null): void {
  userProfileCache.delete(userId)
  if (authUserId) {
    userProfileCache.delete(authUserId)
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user: adminUser } = await assertSuperAdmin(request)

    const { data: body, error: parseError } = await parseRequestBody<{ userId: string; authUserId?: string }>(request, ['userId'])

    if (parseError) return parseError
    const { userId, authUserId } = body!

    const supabase = createServiceRoleSupabase()

    const userProfile = await getUserProfileByProfileId(supabase, userId)
    const targetAuthUserId = authUserId || userProfile?.user_id || null

    await Promise.all([
      supabase.from('bots').delete().eq('user_id', targetAuthUserId || ''),
      supabase.from('user_subscriptions').delete().eq('user_id', userId),
      supabase.from('activity_logs').delete().eq('user_id', userId)
    ])

    const { error: profileError } = await supabase.from('profiles').delete().eq('id', userId)

    if (profileError) {
      logger.error('Error deleting user profile:', profileError)
      return ApiErrors.internalError('Failed to delete user profile')
    }

    if (targetAuthUserId) {
      const { error: authError } = await supabase.auth.admin.deleteUser(targetAuthUserId)

      if (authError) {
        logger.error('Error deleting auth user:', authError)
        logger.warn(`Profile deleted but auth.users deletion failed for ${targetAuthUserId}`)
      } else {
        logger.dev(`User completely deleted: profile=${userId}, auth=${targetAuthUserId}`)
      }
    }

    const adminProfileId = await getAdminProfileId(supabase, adminUser.id)

    if (adminProfileId) {
      await logActivity({
        user_id: adminUser.id,
        action: ActivityTypes.ADMIN_ACTION,
        resource_type: ResourceTypes.USER,
        resource_id: userId,
        description: `Super Admin deleted user: ${userProfile?.email || userId}`,
        metadata: {
          deleted_user_email: userProfile?.email,
          deleted_user_name: userProfile?.full_name,
          admin_email: adminUser.email
        }
      })
    }

    invalidateUserProfileCache(userId, targetAuthUserId)

    return createSuccessResponse(
      {
        deletedProfile: userId,
        deletedAuth: targetAuthUserId || null
      },
      { message: 'User deleted successfully' }
    )
  } catch (error) {
    logger.error('Error in delete user API:', error)

    if (error instanceof SuperAdminUnauthorizedError) {
      return ApiErrors.unauthorized('Super Admin access required')
    }

    return ApiErrors.internalError()
  }
}
