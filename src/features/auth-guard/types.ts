import type { ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase'
import type { SessionManagerConfig } from '@/types/custom-hook'

export type AuthRole = 'user' | 'admin' | 'super_admin'

export type AuthProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'subscription_status' | 'email' | 'full_name'
>

export interface AuthGuardProps {
  children: ReactNode
  requireAuth?: boolean
  requiredRole?: AuthRole
  fallbackUrl?: string
  showLoadingScreen?: boolean
}

export interface AuthState {
  isAuthenticated: boolean | null
  isAuthorized: boolean | null
  isLoading: boolean
  user: User | null
  profile: AuthProfile | null
  error: string | null
}

export interface SessionValidatorProps {
  children: ReactNode
  enableAutoCleanup?: boolean
  checkInterval?: number
  sessionManagerConfig?: SessionManagerConfig
}

export interface UseSessionValidatorReturn {
  sessionValid: boolean | null
  validateSession: () => Promise<boolean>
}
