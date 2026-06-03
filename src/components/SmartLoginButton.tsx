'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { useVerifySuperAdmin } from '@/features/auth/hooks/useAuthHooks'

interface SmartLoginButtonProps {
  className?: string
  children: React.ReactNode
}

export function SmartLoginButton({ className, children }: SmartLoginButtonProps) {
  const [authState, setAuthState] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading')
  const [userType, setUserType] = useState<'regular' | 'super-admin' | 'both' | null>(null)
  const [hasSuperAdminCookie, setHasSuperAdminCookie] = useState(false)
  const router = useRouter()
  const supabase = createClientComponentClient()

  // React Query hook for super admin verification
  const { data: superAdminData, isLoading: superAdminLoading } = useVerifySuperAdmin(hasSuperAdminCookie)

  useEffect(() => {
    if (typeof document === 'undefined') {
      setHasSuperAdminCookie(false)
      return
    }

    setHasSuperAdminCookie(document.cookie.includes('super-admin-session='))
  }, [])

  const checkAuthStatus = useCallback(async () => {
    try {
      // Check regular user session
      const { data: { session } } = await supabase.auth.getSession()

      // Use React Query data for super admin check
      const isSuperAdmin = superAdminData?.authorized === true

      if (session && isSuperAdmin) {
        setAuthState('authenticated')
        setUserType('both')
      } else if (session) {
        setAuthState('authenticated')
        setUserType('regular')
      } else if (isSuperAdmin) {
        setAuthState('authenticated')
        setUserType('super-admin')
      } else {
        setAuthState('unauthenticated')
        setUserType(null)
      }
    } catch (error) {
      console.error('Auth check error:', error)
      setAuthState('unauthenticated')
      setUserType(null)
    }
  }, [supabase, superAdminData])

  useEffect(() => {
    if (!superAdminLoading) {
      checkAuthStatus()
    }
  }, [checkAuthStatus, superAdminLoading])

  const handleClick = () => {
    if (authState === 'authenticated') {
      // User is authenticated, redirect based on type
      if (userType === 'both') {
        router.push('/dashboard-selection')
      } else if (userType === 'super-admin') {
        router.push('/super-admin')
      } else {
        router.push('/dashboard')
      }
    } else {
      // User is not authenticated, go to login
      router.push('/auth/login')
    }
  }

  if (authState === 'loading') {
    return (
      <motion.button
        className={className}
        disabled
      >
        Loading...
      </motion.button>
    )
  }

  if (authState === 'authenticated') {
    return (
      <motion.button
        onClick={handleClick}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        className={className}
      >
        {userType === 'both' ? 'Choose Dashboard' :
          userType === 'super-admin' ? 'Super Admin' : 'Dashboard'}
      </motion.button>
    )
  }

  return (
    <motion.button
      onClick={handleClick}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      className={className}
    >
      {children}
    </motion.button>
  )
}

// Simple version for cases where we just want to redirect to login
export function SimpleLoginButton({ className, children }: SmartLoginButtonProps) {
  return (
    <Link href="/auth/login">
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        className={className}
      >
        {children}
      </motion.button>
    </Link>
  )
}
