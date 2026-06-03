import type { ReactNode } from 'react'

export interface SuperAdminSessionData {
  userId: string
  expiresAt: number
}

export interface SuperAdminVerifyResponse {
  authorized: boolean
  error?: string
}

export interface ClientGuardProps {
  children: ReactNode
}

export type GuardState = 'loading' | 'authorized' | 'unauthorized'
