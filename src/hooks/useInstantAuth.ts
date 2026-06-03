'use client'

import { useState, useEffect } from 'react'

interface InstantAuthState {
  isAuthenticated: boolean
  isLoading: boolean
}

type SupabaseSessionPayload = {
  access_token?: string
  session?: {
    access_token?: string
  }
}

const AUTH_RECHECK_DELAY_MS = 100

function createUnauthenticatedState(): InstantAuthState {
  return {
    isAuthenticated: false,
    isLoading: false
  }
}

function hasAccessToken(payload: unknown): boolean {
  const parsed = payload as SupabaseSessionPayload
  return Boolean(parsed?.access_token || parsed?.session?.access_token)
}

function hasValidSupabaseTokenInStorage(): boolean {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) {
      continue
    }

    try {
      const value = localStorage.getItem(key)
      if (!value) {
        continue
      }

      const payload = JSON.parse(value) as unknown
      if (hasAccessToken(payload)) {
        return true
      }
    } catch {
    }
  }

  return false
}

function computeInstantAuthState(): InstantAuthState {
  if (typeof window === 'undefined') {
    return createUnauthenticatedState()
  }

  return {
    isAuthenticated: hasValidSupabaseTokenInStorage(),
    isLoading: false
  }
}

export function useInstantAuth(): InstantAuthState {
  const [state, setState] = useState<InstantAuthState>({
    isAuthenticated: false,
    isLoading: true
  })

  useEffect(() => {
    const checkAuthInstantly = () => {
      try {
        setState(computeInstantAuthState())
      } catch {
        setState(createUnauthenticatedState())
      }
    }

    checkAuthInstantly()

    const timeout = setTimeout(checkAuthInstantly, AUTH_RECHECK_DELAY_MS)

    return () => clearTimeout(timeout)
  }, [])

  return state
}

export function useInstantAuthUI() {
  const { isAuthenticated, isLoading } = useInstantAuth()

  return {
    isAuthenticated,
    isLoading,
    showAuthButtons: !isAuthenticated && !isLoading,
    showDashboard: isAuthenticated && !isLoading,
    showLoading: isLoading,
    getDashboardUrl: () => isAuthenticated ? '/dashboard' : '/auth/login'
  }
}
