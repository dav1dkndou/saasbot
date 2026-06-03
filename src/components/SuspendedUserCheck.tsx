'use client'

import { useEffect, useRef } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { getSessionCached } from '@/lib/session-cache'

const INITIAL_CHECK_DELAY_MS = 2000
const CHECK_INTERVAL_MS = 120000
const PROFILE_CHECK_CACHE_TTL_MS = 90000

const lastProfileCheckMap = new Map<string, number>()

const shouldSkipProfileCheck = (userId: string) => {
  const lastCheckedAt = lastProfileCheckMap.get(userId)
  if (!lastCheckedAt) {
    return false
  }

  return Date.now() - lastCheckedAt < PROFILE_CHECK_CACHE_TTL_MS
}

const markProfileChecked = (userId: string) => {
  lastProfileCheckMap.set(userId, Date.now())
}

export default function SuspendedUserCheck() {
  const router = useRouter()
  const supabase = createClientComponentClient()
  const hasCheckedRef = useRef(false)

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null
    let isMounted = true

    const checkSuspensionStatus = async () => {
      try {
        const { session } = await getSessionCached()

        if (!session || !isMounted) {
          return
        }

        const userId = session.user.id
        if (shouldSkipProfileCheck(userId)) {
          return
        }

        markProfileChecked(userId)

        const { data: profile, error } = await supabase
          .from('profiles')
          .select('subscription_status')
          .eq('user_id', userId)
          .single()

        if (!error && profile && profile.subscription_status === 'suspended' && isMounted) {
          toast.error('Akun Anda telah di-suspend oleh administrator')
          router.push('/auth/suspended')
          if (intervalId) {
            clearInterval(intervalId)
          }
        }
      } catch (_error) {
        return
      }
    }

    const initialTimeout = setTimeout(() => {
      if (!hasCheckedRef.current) {
        hasCheckedRef.current = true
        checkSuspensionStatus()
      }
    }, INITIAL_CHECK_DELAY_MS)

    intervalId = setInterval(checkSuspensionStatus, CHECK_INTERVAL_MS)

    return () => {
      isMounted = false
      clearTimeout(initialTimeout)
      if (intervalId) {
        clearInterval(intervalId)
      }
    }
  }, [router, supabase])

  return null
}
