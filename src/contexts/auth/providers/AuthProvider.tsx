'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useAuthData } from '../hooks/useAuthData'
import type { AuthContextType } from '@/features/plans/types'

const AuthContext = createContext<AuthContextType | undefined>(undefined)

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const authData = useAuthData()

  const contextValue = useMemo<AuthContextType>(
    () => ({
      ...authData,
      refetchProfile: authData.refetchProfile
    }),
    [authData]
  )

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
