import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/contexts/auth'
import { setSessionFromTokens, exchangeCodeForSession, checkSuperAdminStatus } from '../api/auth-callback.api'
import { parseHashTokens, shouldRedirectToResetPassword } from '../lib/callback-utils'
import type { AuthCallbackParams } from '../types'

const DEFAULT_NEXT_PATH = '/dashboard'
const RESET_PASSWORD_PATH = '/auth/reset-password'
const DASHBOARD_SELECTION_PATH = '/dashboard-selection'
const CALLBACK_ERROR_MESSAGE = 'An error occurred. Please try again.'

const resolveNextPath = (next: string | null | undefined) => next || DEFAULT_NEXT_PATH

const buildCallbackParams = (searchParams: ReturnType<typeof useSearchParams>): AuthCallbackParams => ({
  code: searchParams?.get('code'),
  next: searchParams?.get('next') ?? DEFAULT_NEXT_PATH,
  type: searchParams?.get('type')
})

const shouldGoToResetPassword = (type: string | null | undefined, next: string | null | undefined) =>
  shouldRedirectToResetPassword(type ?? null, next ?? null)

export function useAuthCallback() {
  const { user } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleCallback = async () => {
      try {
        const params = buildCallbackParams(searchParams)
        const hashTokens = parseHashTokens()

        if (hashTokens.accessToken && hashTokens.refreshToken) {
          await setSessionFromTokens(hashTokens.accessToken, hashTokens.refreshToken)

          if (shouldGoToResetPassword(hashTokens.recoveryType, params.next)) {
            router.push(RESET_PASSWORD_PATH)
            return
          }
        }

        if (params.code) {
          await exchangeCodeForSession(params.code)

          if (shouldGoToResetPassword(params.type, params.next)) {
            router.push(RESET_PASSWORD_PATH)
            return
          }

          if (user) {
            const superAdmin = await checkSuperAdminStatus(user.id)

            if (superAdmin) {
              router.push(DASHBOARD_SELECTION_PATH)
              return
            }
          }
        }

        router.push(resolveNextPath(params.next))
      } catch {
        setError(CALLBACK_ERROR_MESSAGE)
      }
    }

    void handleCallback()
  }, [router, searchParams, user])

  return { error }
}
