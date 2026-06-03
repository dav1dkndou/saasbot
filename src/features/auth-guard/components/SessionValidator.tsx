'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { emergencyLogout } from '@/lib/auth-logout'
import type { Database } from '@/lib/supabase'
import { withTimeout } from '@/lib/async-timeout'
import type { SessionValidatorProps, UseSessionValidatorReturn } from '../types'

const DEFAULT_CHECK_INTERVAL = 300000
const DEFAULT_INACTIVITY_TIMEOUT = 30 * 60 * 1000
const INACTIVITY_CHECK_INTERVAL = 60000
const SESSION_VALIDATION_TIMEOUT_MS = 20000
const LOGIN_PATH = '/auth/login'
const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']

const isSessionExpired = (expiresAt?: number | null): boolean => {
    if (!expiresAt) {
        return false
    }

    return expiresAt < Math.floor(Date.now() / 1000)
}

const hasInactiveTimedOut = (lastActivity: number, inactivityTimeout: number): boolean =>
    Date.now() - lastActivity > inactivityTimeout

const useActivityTimestamp = (enabled: boolean): number => {
    const [lastActivity, setLastActivity] = useState(() => Date.now())

    useEffect(() => {
        if (!enabled) {
            return
        }

        const updateActivity = () => setLastActivity(Date.now())

        ACTIVITY_EVENTS.forEach((eventName) => {
            window.addEventListener(eventName, updateActivity, { passive: true })
        })

        return () => {
            ACTIVITY_EVENTS.forEach((eventName) => {
                window.removeEventListener(eventName, updateActivity)
            })
        }
    }, [enabled])

    return lastActivity
}

export function SessionValidator({
    children,
    enableAutoCleanup = true,
    checkInterval = DEFAULT_CHECK_INTERVAL,
    sessionManagerConfig
}: SessionValidatorProps) {
    const router = useRouter()
    const supabase = createClientComponentClient<Database>()

    const enableInactivityLogout = sessionManagerConfig?.enableInactivityLogout ?? false
    const inactivityTimeout = sessionManagerConfig?.inactivityTimeout ?? DEFAULT_INACTIVITY_TIMEOUT
    const onSessionExpired = sessionManagerConfig?.onSessionExpired
    const onInactivityTimeout = sessionManagerConfig?.onInactivityTimeout

    const lastActivity = useActivityTimestamp(enableInactivityLogout)

    useEffect(() => {
        if (!enableInactivityLogout) {
            return
        }

        const inactivityTimer = setInterval(() => {
            if (hasInactiveTimedOut(lastActivity, inactivityTimeout)) {
                onInactivityTimeout?.()
                emergencyLogout(LOGIN_PATH)
            }
        }, INACTIVITY_CHECK_INTERVAL)

        return () => clearInterval(inactivityTimer)
    }, [enableInactivityLogout, inactivityTimeout, lastActivity, onInactivityTimeout])

    const validateSession = useCallback(async (): Promise<boolean> => {
        try {
            const {
                data: { session },
                error: sessionError
            } = await withTimeout(
                supabase.auth.getSession(),
                SESSION_VALIDATION_TIMEOUT_MS,
                'Session validation timed out'
            )

            if (sessionError || !session) {
                if (enableAutoCleanup) {
                    emergencyLogout(LOGIN_PATH)
                }
                return false
            }

            if (isSessionExpired(session.expires_at)) {
                if (enableAutoCleanup) {
                    onSessionExpired?.()
                    emergencyLogout(LOGIN_PATH)
                }
                return false
            }

            const profileResult = await withTimeout(
                supabase
                    .from('profiles')
                    .select('id, subscription_status, email')
                    .eq('user_id', session.user.id)
                    .single(),
                SESSION_VALIDATION_TIMEOUT_MS,
                'Profile validation timed out'
            )

            if (profileResult.error) {
                if (enableAutoCleanup) {
                    emergencyLogout(LOGIN_PATH)
                }
                return false
            }

            if (profileResult.data?.subscription_status === 'suspended') {
                router.push('/auth/suspended')
                return false
            }

            return true
        } catch {
            if (enableAutoCleanup) {
                emergencyLogout(LOGIN_PATH)
            }
            return false
        }
    }, [enableAutoCleanup, onSessionExpired, router, supabase])

    useEffect(() => {
        void validateSession()
    }, [validateSession])

    useEffect(() => {
        if (!enableAutoCleanup) {
            return
        }

        const checkTimer = setInterval(() => {
            void validateSession()
        }, checkInterval)

        return () => clearInterval(checkTimer)
    }, [checkInterval, enableAutoCleanup, validateSession])

    useEffect(() => {
        const {
            data: { subscription }
        } = supabase.auth.onAuthStateChange(async (event) => {
            if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
                await validateSession()
            }
        })

        return () => subscription?.unsubscribe()
    }, [supabase.auth, validateSession])

    return <>{children}</>
}

export function useSessionValidator(): UseSessionValidatorReturn {
    const [sessionValid, setSessionValid] = useState<boolean | null>(null)
    const supabase = createClientComponentClient<Database>()

    const validateSession = useCallback(async (): Promise<boolean> => {
        try {
            const {
                data: { session },
                error
            } = await withTimeout(
                supabase.auth.getSession(),
                SESSION_VALIDATION_TIMEOUT_MS,
                'Session validation timed out'
            )

            if (error || !session || isSessionExpired(session.expires_at)) {
                setSessionValid(false)
                return false
            }

            setSessionValid(true)
            return true
        } catch {
            setSessionValid(false)
            return false
        }
    }, [supabase])

    useEffect(() => {
        void validateSession()
    }, [validateSession])

    return { sessionValid, validateSession }
}
