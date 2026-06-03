'use client'

import { useAuthCallback } from '../hooks/useAuthCallback'
import { CallbackLoading } from './CallbackLoading'
import { CallbackError } from './CallbackError'

interface AuthCallbackViewState {
  error: string | null
}

export function AuthCallbackHandler() {
  const state: AuthCallbackViewState = useAuthCallback()

  if (state.error) {
    return <CallbackError message={state.error} />
  }

  return <CallbackLoading />
}
