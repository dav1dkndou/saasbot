import { apiInstance } from '@/lib/axios'
import { logger } from '@/lib/logger'
import { withAppBasePath } from '@/lib/url-utils'
import { SuperAdminSessionData, SuperAdminVerifyResponse } from '../types'
import { SESSION_COOKIE_NAME, SUPER_ADMIN_LOGIN_PATH, VERIFY_ENDPOINT } from './constants'

type ReplaceRouter = {
  replace: (path: string) => void
}

type VerifyEndpointResponse = {
  authorized: boolean
  error?: string
}

const SUPER_ADMIN_VERIFIED_KEY = 'super-admin-session-verified'
const SUPER_ADMIN_USER_ID_KEY = 'super-admin-user-id'

function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') {
    return null
  }

  const cookie = document.cookie.split('; ').find(row => row.startsWith(`${name}=`))
  if (!cookie) {
    return null
  }

  const encoded = cookie.split('=')[1]
  return encoded || null
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Verification failed'
}

function getLoginPath(): string {
  return withAppBasePath(SUPER_ADMIN_LOGIN_PATH)
}

export function clearSuperAdminSession(): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    document.cookie = `${SESSION_COOKIE_NAME}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`
    localStorage.removeItem(SUPER_ADMIN_VERIFIED_KEY)
    localStorage.removeItem(SUPER_ADMIN_USER_ID_KEY)
    logger.dev('[SuperAdminGuard] Session cleared')
  } catch (error) {
    console.error(' [SuperAdminGuard] Error clearing session:', error)
  }
}

export function getSuperAdminSessionData(): SuperAdminSessionData | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    const encoded = getCookieValue(SESSION_COOKIE_NAME)
    if (!encoded) {
      return null
    }

    return JSON.parse(atob(encoded)) as SuperAdminSessionData
  } catch (error) {
    console.error(' [SuperAdminGuard] Failed to parse session:', error)
    return null
  }
}

export function isSessionExpired(expiresAt: number): boolean {
  return Date.now() > expiresAt
}

export function redirectToLogin(router?: ReplaceRouter | null): void {
  const loginPath = getLoginPath()

  try {
    clearSuperAdminSession()

    if (typeof window !== 'undefined' && router) {
      router.replace(loginPath)
      return
    }
  } catch (error) {
    console.error(' [SuperAdminGuard] Redirect error:', error)
  }

  if (typeof window !== 'undefined') {
    window.location.href = loginPath
  }
}

export async function verifySuperAdminAccess(): Promise<SuperAdminVerifyResponse> {
  console.warn('[SuperAdminGuard] verifySuperAdminAccess() is deprecated. Use server-side guard instead.')

  try {
    const { data } = await apiInstance.get<VerifyEndpointResponse>(
      VERIFY_ENDPOINT,
      {
        withCredentials: true,
      }
    )

    return {
      authorized: data.authorized === true,
      error: data.error,
    }
  } catch (error) {
    console.error(' [SuperAdminGuard] Verification error:', error)
    return {
      authorized: false,
      error: getErrorMessage(error),
    }
  }
}
