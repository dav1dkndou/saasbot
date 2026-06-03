'use client'

import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { useNotificationsQuery } from '@/features/notifications'

export function useNotifications() {
  const { user } = useAuth()
  const userId = user?.id

  return useNotificationsQuery(userId)
}
