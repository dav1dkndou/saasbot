import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { SuperAdminStatus } from '../types'

const SUPER_ADMINS_TABLE = 'super_admins'
const ACTIVE_STATUS = 'active'
const SUPER_ADMIN_SELECT = 'id,status,email'
const SUPER_ADMIN_STATUS_TTL_MS = 3 * 60 * 1000

type SuperAdminCacheEntry = {
  data: SuperAdminStatus | null
  expiresAt: number
}

const superAdminStatusCache = new Map<string, SuperAdminCacheEntry>()
const superAdminPendingRequests = new Map<string, Promise<SuperAdminStatus | null>>()

let supabaseClient: ReturnType<typeof createClientComponentClient> | null = null

const getSupabaseClient = () => {
  if (!supabaseClient) {
    supabaseClient = createClientComponentClient()
  }

  return supabaseClient
}

const isSuperAdminStatus = (value: unknown): value is SuperAdminStatus => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.status === 'string' &&
    typeof candidate.email === 'string'
  )
}

export async function checkSuperAdminStatus(
  userId: string,
  forceRefresh = false
): Promise<SuperAdminStatus | null> {
  const now = Date.now()

  if (!forceRefresh) {
    const cached = superAdminStatusCache.get(userId)
    if (cached && cached.expiresAt > now) {
      return cached.data
    }

    const pending = superAdminPendingRequests.get(userId)
    if (pending) {
      return pending
    }
  }

  const request = (async () => {
    const supabase = getSupabaseClient()

    const { data, error } = await supabase
      .from(SUPER_ADMINS_TABLE)
      .select(SUPER_ADMIN_SELECT)
      .eq('user_id', userId)
      .eq('status', ACTIVE_STATUS)
      .maybeSingle()

    if (error) {
      superAdminStatusCache.set(userId, {
        data: null,
        expiresAt: Date.now() + SUPER_ADMIN_STATUS_TTL_MS,
      })
      return null
    }

    const resolved = isSuperAdminStatus(data) ? data : null
    superAdminStatusCache.set(userId, {
      data: resolved,
      expiresAt: Date.now() + SUPER_ADMIN_STATUS_TTL_MS,
    })

    return resolved
  })()

  superAdminPendingRequests.set(userId, request)

  try {
    return await request
  } finally {
    superAdminPendingRequests.delete(userId)
  }
}

export function clearSuperAdminStatusCache(userId?: string) {
  if (userId) {
    superAdminStatusCache.delete(userId)
    superAdminPendingRequests.delete(userId)
    return
  }

  superAdminStatusCache.clear()
  superAdminPendingRequests.clear()
}
