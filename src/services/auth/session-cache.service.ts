import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { serverCache } from '@/lib/server-cache'
import { CACHE_TTL } from '@/lib/cache-keys'
import type { Database } from '@/lib/supabase'

const SESSION_CACHE_PREFIX = 'session'
const PROFILE_CACHE_PREFIX = 'profile'

export interface CachedUser {
  id: string
  email: string | undefined
  user_metadata: Record<string, unknown>
}

export interface CachedProfile {
  id: string
  user_id: string
  email: string
  full_name: string | null
  subscription_plan: string | null
  subscription_status: string | null
  avatar_url: string | null
  phone: string | null
}

export interface CachedSubscription {
  id: string
  status: string
  plan_slug: string
  plan_name: string
  is_trial: boolean
  trial_ends_at: string | null
}

export interface CachedSessionData {
  user: CachedUser | null
  profile: CachedProfile | null
  subscription: CachedSubscription | null
  cachedAt: number
}

export class SessionCacheService {
  private sessionCacheKey(userId: string): string {
    return `${SESSION_CACHE_PREFIX}:${userId}`
  }

  private profileCacheKey(userId: string): string {
    return `${PROFILE_CACHE_PREFIX}:${userId}`
  }

  async getCachedSession(): Promise<CachedSessionData | null> {
    const cookieStore = await cookies()
    const supabase = createServerClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options)
            })
          },
        },
      }
    )

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()

    if (error || !user) {
      return null
    }

    const cacheKey = this.sessionCacheKey(user.id)
    const cached = await serverCache.get<CachedSessionData>(cacheKey)

    if (cached) {
      return cached
    }

    // Fetch fresh data
    const [profileResult, subscriptionResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, user_id, email, full_name, subscription_plan, subscription_status, avatar_url, phone')
        .eq('user_id', user.id)
        .single(),
      supabase
        .from('subscriptions')
        .select('id, status, plan_slug, plan_name, is_trial, trial_ends_at')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .single(),
    ])

    const sessionData: CachedSessionData = {
      user: {
        id: user.id,
        email: user.email,
        user_metadata: user.user_metadata || {},
      },
      profile: profileResult.data || null,
      subscription: subscriptionResult.data || null,
      cachedAt: Date.now(),
    }

    await serverCache.set(cacheKey, sessionData, { ttl: CACHE_TTL.SESSION })

    return sessionData
  }

  async invalidateSession(userId: string): Promise<void> {
    const cacheKey = this.sessionCacheKey(userId)
    await serverCache.delete(cacheKey)
  }

  async invalidateProfile(userId: string): Promise<void> {
    const cacheKey = this.profileCacheKey(userId)
    await serverCache.delete(cacheKey)
  }
}

export const sessionCacheService = new SessionCacheService()
