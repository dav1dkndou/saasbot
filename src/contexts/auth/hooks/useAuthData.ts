'use client'

import { useQuery } from '@tanstack/react-query'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { useEffect, useRef, useState } from 'react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase'
import type { SessionState } from '@/types/session'
import { fetchUserProfile, type UserProfile } from '@/features/profile'
import { cleanupSuperAdminSessionCookie } from '@/lib/super-admin-session-cleanup'
import { withTimeout } from '@/lib/async-timeout'

const USER_PROFILE_QUERY_KEY = 'user-profile'
const USER_PROFILE_GC_TIME = 10 * 60 * 1000
const USER_PROFILE_RETRY = 2
const AUTH_BOOTSTRAP_TIMEOUT_MS = 20000

let globalSupabaseUser: SupabaseUser | null = null
let globalIsLoadingUser = true
let globalSubscriptionUnsubscribe: (() => void) | null = null

const resolveProfileError = (error: Error | null): string | null => error?.message || null

const buildSessionState = (
  user: SupabaseUser | null,
  profile: UserProfile | null,
  isLoading: boolean,
  error: string | null
): SessionState => ({
  isAuthenticated: Boolean(user && profile),
  user,
  profile,
  isLoading,
  error,
  lastActivity: Date.now()
})

const clearSuperAdminSessionIfNeeded = (user: SupabaseUser | null) => {
  if (!user) {
    cleanupSuperAdminSessionCookie()
  }
}

export function useAuthData() {
  const [supabaseUser, setSupabaseUser] = useState<SupabaseUser | null>(globalSupabaseUser)
  const [isLoadingUser, setIsLoadingUser] = useState(globalIsLoadingUser)
  const supabase = createClientComponentClient<Database>()
  const initRef = useRef(false)

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true

    const setupAuth = async () => {
      try {
        const {
          data: { user }
        } = await withTimeout(
          supabase.auth.getUser(),
          AUTH_BOOTSTRAP_TIMEOUT_MS,
          'Auth bootstrap timed out'
        )

        globalSupabaseUser = user || null
        setSupabaseUser(globalSupabaseUser)
        clearSuperAdminSessionIfNeeded(user || null)
      } catch (error) {
        const message = error instanceof Error ? error.message.toLowerCase() : ''
        const isTransientError = message.includes('timeout') || message.includes('network') || message.includes('fetch')

        if (!isTransientError) {
          globalSupabaseUser = null
          setSupabaseUser(null)
          cleanupSuperAdminSessionCookie()
        }
      } finally {
        globalIsLoadingUser = false
        setIsLoadingUser(false)
      }
    }

    void setupAuth()

    if (!globalSubscriptionUnsubscribe) {
      const {
        data: { subscription }
      } = supabase.auth.onAuthStateChange((_event, session) => {
        const activeUser = session?.user || null
        globalSupabaseUser = activeUser
        setSupabaseUser(activeUser)
        clearSuperAdminSessionIfNeeded(activeUser)
      })

      globalSubscriptionUnsubscribe = subscription?.unsubscribe || null
    }

    return () => {
    }
  }, [supabase.auth])

  const {
    data: profile,
    isLoading: isLoadingProfile,
    error: profileError,
    refetch: refetchProfile
  } = useQuery<UserProfile, Error>({
    queryKey: [USER_PROFILE_QUERY_KEY, supabaseUser?.id],
    queryFn: fetchUserProfile,
    enabled: !!supabaseUser,
    gcTime: USER_PROFILE_GC_TIME,
    retry: USER_PROFILE_RETRY,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
    refetchOnReconnect: true
  })

  const normalizedProfile = profile || null
  const profileErrorMessage = resolveProfileError(profileError)
  const isAuthenticated = Boolean(supabaseUser && normalizedProfile)

  return {
    user: supabaseUser,
    profile: normalizedProfile,
    isLoadingUser,
    isLoadingProfile,
    userError: null,
    profileError: profileErrorMessage,
    isAuthenticated,
    sessionState: buildSessionState(
      supabaseUser,
      normalizedProfile,
      isLoadingUser || isLoadingProfile,
      profileErrorMessage
    ),
    refetchUser: async () => {
      const {
        data: { user }
      } = await withTimeout(
        supabase.auth.getUser(),
        AUTH_BOOTSTRAP_TIMEOUT_MS,
        'Auth refetch timed out'
      )
      const activeUser = user || null
      globalSupabaseUser = activeUser
      setSupabaseUser(activeUser)
      clearSuperAdminSessionIfNeeded(activeUser)
    },
    refetchProfile: async () => {
      await refetchProfile()
    }
  }
}
