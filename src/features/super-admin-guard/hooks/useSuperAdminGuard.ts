'use client'

import { useEffect } from 'react'
import { GuardState } from '../types'

const DEFAULT_GUARD_STATE: GuardState = 'authorized'
const DEPRECATED_WARNING =
  '[useSuperAdminGuard] This hook is deprecated. Authorization is handled server-side.'

export function useSuperAdminGuard() {
  useEffect(() => {
    console.warn(DEPRECATED_WARNING)
  }, [])

  return { state: DEFAULT_GUARD_STATE }
}
