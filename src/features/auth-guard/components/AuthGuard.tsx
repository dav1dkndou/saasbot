'use client'

import { useEffect, useRef, useState, type ComponentType } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { RefreshCw } from 'lucide-react'
import type { Database } from '@/lib/supabase'
import { getSessionCached } from '@/lib/session-cache'
import { withTimeout } from '@/lib/async-timeout'
import type { AuthGuardProps, AuthProfile, AuthState } from '../types'

const SESSION_RETRY_ATTEMPTS = 3
const SESSION_RETRY_BASE_DELAY_MS = 500
const AUTH_QUERY_TIMEOUT_MS = 20000
const SESSION_EXPIRED_MESSAGE = 'Sesi Anda telah berakhir, silakan login kembali'
const PROFILE_NOT_FOUND_MESSAGE = 'Profile tidak ditemukan'
const SUSPENDED_ACCOUNT_MESSAGE = 'Akun Anda telah disuspend'
const ACCESS_DENIED_MESSAGE = 'Anda tidak memiliki akses ke halaman ini'
const AUTH_VERIFICATION_ERROR_MESSAGE = 'Terjadi kesalahan saat memverifikasi akses'
const LOGOUT_MESSAGE = 'Anda telah logout'

type SessionResult = Awaited<ReturnType<typeof getSessionCached>>

interface GuardSessionResult {
  session: SessionResult['session']
  error: string | null
}

const toErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message
  }

  return typeof error === 'string' ? error : 'Unknown error'
}

const wait = (delayMs: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, delayMs)
  })

const buildLoginUrl = (fallbackUrl: string, params: Record<string, string>) => {
  const loginUrl = new URL(fallbackUrl, window.location.origin)

  Object.entries(params).forEach(([key, value]) => {
    loginUrl.searchParams.set(key, value)
  })

  return loginUrl.toString()
}

const fetchSessionWithRetry = async (): Promise<GuardSessionResult> => {
  let latestResult: GuardSessionResult = { session: null, error: null }

  for (let attempt = 1; attempt <= SESSION_RETRY_ATTEMPTS; attempt += 1) {
    try {
      const currentResult = await getSessionCached()
      latestResult = {
        session: currentResult.session,
        error: currentResult.error?.message ?? null
      }
    } catch (error) {
      latestResult = {
        session: null,
        error: toErrorMessage(error)
      }
    }

    if (!latestResult.error) {
      return latestResult
    }

    if (attempt < SESSION_RETRY_ATTEMPTS) {
      await wait(attempt * SESSION_RETRY_BASE_DELAY_MS)
    }
  }

  return latestResult
}

const isSessionExpiredError = (value: string | null) => {
  const normalizedValue = (value ?? '').toLowerCase()
  return normalizedValue.includes('sesi') || normalizedValue.includes('session')
}

const isTransientAuthError = (value: string | null) => {
  const normalizedValue = (value ?? '').toLowerCase()
  return normalizedValue.includes('timeout') || normalizedValue.includes('network') || normalizedValue.includes('fetch')
}

export function AuthGuard({
  children,
  requireAuth = true,
  requiredRole = 'user',
  fallbackUrl = '/auth/login',
}: AuthGuardProps) {
  const [authState, setAuthState] = useState<AuthState>({
    isAuthenticated: null,
    isAuthorized: null,
    isLoading: true,
    user: null,
    profile: null,
    error: null
  })
  const initialCheckDoneRef = useRef(false)

  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClientComponentClient<Database>()

  useEffect(() => {
    let isMounted = true

    const checkAuth = async (isInitialCheck = false) => {
      try {
        if (isInitialCheck || !initialCheckDoneRef.current) {
          setAuthState((prev) => ({ ...prev, isLoading: true, error: null }))
        }

        const { session, error: sessionError } = await fetchSessionWithRetry()

        if (sessionError) {
          if (!isMounted) return

          if (isTransientAuthError(sessionError) && initialCheckDoneRef.current) {
            setAuthState((prev) => ({
              ...prev,
              isLoading: false,
              error: AUTH_VERIFICATION_ERROR_MESSAGE
            }))
            return
          }

          setAuthState({
            isAuthenticated: false,
            isAuthorized: false,
            isLoading: false,
            user: null,
            profile: null,
            error: SESSION_EXPIRED_MESSAGE
          })

          if (requireAuth) {
            const loginUrl = buildLoginUrl(fallbackUrl, {
              returnUrl: window.location.pathname,
              sessionExpired: 'true'
            })
            router.push(loginUrl)
          }

          return
        }

        if (!session) {
          if (!isMounted) return

          setAuthState({
            isAuthenticated: false,
            isAuthorized: false,
            isLoading: false,
            user: null,
            profile: null,
            error: null
          })

          if (requireAuth) {
            const loginUrl = buildLoginUrl(fallbackUrl, {
              returnUrl: window.location.pathname
            })
            router.push(loginUrl)
          }

          return
        }

        const profileResult = await withTimeout(
          supabase
            .from('profiles')
            .select('id, subscription_status, email, full_name')
            .eq('user_id', session.user.id)
            .limit(1)
            .maybeSingle<AuthProfile>(),
          AUTH_QUERY_TIMEOUT_MS,
          'Profile verification timed out'
        )

        const normalizedProfile = profileResult.data
        const normalizedProfileError = profileResult.error

        if (normalizedProfileError) {
          if (!isMounted) return

          const profileErrorMessage = String(normalizedProfileError.message ?? '')
          if (isTransientAuthError(profileErrorMessage) && initialCheckDoneRef.current) {
            setAuthState((prev) => ({
              ...prev,
              isLoading: false,
              user: session.user,
              error: AUTH_VERIFICATION_ERROR_MESSAGE
            }))
            return
          }

          setAuthState({
            isAuthenticated: true,
            isAuthorized: false,
            isLoading: false,
            user: session.user,
            profile: null,
            error: PROFILE_NOT_FOUND_MESSAGE
          })

          const loginUrl = buildLoginUrl(fallbackUrl, {
            error: 'profile_not_found'
          })
          router.push(loginUrl)
          return
        }

        if (!normalizedProfile) {
          if (!isMounted) return

          setAuthState({
            isAuthenticated: true,
            isAuthorized: false,
            isLoading: false,
            user: session.user,
            profile: null,
            error: PROFILE_NOT_FOUND_MESSAGE
          })

          const loginUrl = buildLoginUrl(fallbackUrl, {
            error: 'profile_not_found'
          })
          router.push(loginUrl)
          return
        }

        if (normalizedProfile.subscription_status === 'suspended') {
          if (!isMounted) return

          setAuthState({
            isAuthenticated: true,
            isAuthorized: false,
            isLoading: false,
            user: session.user,
            profile: normalizedProfile,
            error: SUSPENDED_ACCOUNT_MESSAGE
          })

          router.push('/auth/suspended')
          return
        }

        let isAuthorized = true

        if (requiredRole === 'super_admin') {
          const { data: superAdmin, error: superAdminError } = await withTimeout(
            supabase
              .from('super_admins')
              .select('status')
              .eq('user_id', session.user.id)
              .eq('status', 'active')
              .single(),
            AUTH_QUERY_TIMEOUT_MS,
            'Super admin verification timed out'
          )

          isAuthorized = !superAdminError && !!superAdmin
        }

        if (!isAuthorized) {
          if (!isMounted) return

          setAuthState({
            isAuthenticated: true,
            isAuthorized: false,
            isLoading: false,
            user: session.user,
            profile: normalizedProfile,
            error: ACCESS_DENIED_MESSAGE
          })

          const homeUrl = new URL('/', window.location.origin)
          homeUrl.searchParams.set('error', 'insufficient_permissions')
          router.push(homeUrl.toString())
          return
        }

        if (!isMounted) return

        setAuthState({
          isAuthenticated: true,
          isAuthorized: true,
          isLoading: false,
          user: session.user,
          profile: normalizedProfile,
          error: null
        })
        initialCheckDoneRef.current = true
      } catch {
        if (!isMounted) return

        setAuthState((prev) => ({
          ...prev,
          isLoading: false,
          error: AUTH_VERIFICATION_ERROR_MESSAGE
        }))
      }
    }

    checkAuth(true)

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        initialCheckDoneRef.current = false

        setAuthState({
          isAuthenticated: false,
          isAuthorized: false,
          isLoading: false,
          user: null,
          profile: null,
          error: LOGOUT_MESSAGE
        })

        if (requireAuth) {
          router.push('/auth/login')
        }
      } else if (event === 'SIGNED_IN') {
        checkAuth(false)
      } else if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        if (session && initialCheckDoneRef.current) {
          setAuthState((prev) => ({
            ...prev,
            user: session.user
          }))
        }
      }
    })

    return () => {
      isMounted = false
      subscription?.unsubscribe()
    }
  }, [supabase, router, requireAuth, requiredRole, fallbackUrl])

  if (authState.isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900/20 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-600/20 rounded-full mb-4">
            <RefreshCw className="w-6 h-6 text-blue-400 animate-spin" />
          </div>
          <p className="text-white/80 text-sm">Memverifikasi sesi...</p>
        </div>
      </div>
    )
  }

  if (authState.error) {
    const isSessionExpired = searchParams?.get('sessionExpired') === 'true'
    if (isSessionExpired || isSessionExpiredError(authState.error)) {
      if (requireAuth) {
        const loginUrl = buildLoginUrl(fallbackUrl, {
          returnUrl: window.location.pathname
        })
        router.push(loginUrl)
        return null
      }
    }

    return <>{children}</>
  }

  if (requireAuth && !authState.isAuthenticated) {
    return null
  }

  if (requireAuth && !authState.isAuthorized) {
    return null
  }

  return <>{children}</>
}

export function withAuthGuard<T extends object>(
  Component: ComponentType<T>,
  guardOptions?: Partial<AuthGuardProps>
) {
  return function GuardedComponent(props: T) {
    return (
      <AuthGuard {...guardOptions}>
        <Component {...props} />
      </AuthGuard>
    )
  }
}
