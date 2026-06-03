'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { checkSuperAdminStatus } from '../api/super-admin.api'

const LOGIN_ROUTE = '/auth/login'
const USER_DASHBOARD_ROUTE = '/dashboard'

export function useSuperAdminCheck() {
  const { user } = useAuth()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [isAuthorized, setIsAuthorized] = useState(false)

  const checkAuthorization = useCallback(async () => {
    setLoading(true)

    try {
      if (!user) {
        setIsAuthorized(false)
        router.replace(LOGIN_ROUTE)
        return
      }

      const superAdmin = await checkSuperAdminStatus(user.id)

      if (!superAdmin) {
        setIsAuthorized(false)
        router.replace(USER_DASHBOARD_ROUTE)
        return
      }

      setIsAuthorized(true)
    } catch {
      setIsAuthorized(false)
      router.replace(USER_DASHBOARD_ROUTE)
    } finally {
      setLoading(false)
    }
  }, [user, router])

  useEffect(() => {
    checkAuthorization()
  }, [checkAuthorization])

  return {
    loading,
    isAuthorized
  }
}
