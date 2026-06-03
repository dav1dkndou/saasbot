'use client'

import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { toast } from 'sonner'
import { fetchSuperAdminUsers } from '../api/fetchUsers'
import { SuperAdminUser } from '../types'

const QUERY_KEYS = {
  USERS: ['super-admin-users'] as const,
}

const DEFAULT_NEW_USER_WINDOW_HOURS = 24

interface FetchUsersParams {
  page?: number
  limit?: number
  search?: string
  status?: string
}

export function useSuperAdminUsers(params?: FetchUsersParams) {
  const query = useQuery({
    queryKey: [...QUERY_KEYS.USERS, params],
    queryFn: () => fetchSuperAdminUsers(params),
    staleTime: 60 * 1000,
    gcTime: CACHE_TIME,
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  const users = useMemo(() => query.data?.users ?? [], [query.data?.users])
  const stats = query.data?.stats ?? null
  const newUsers = query.data?.new_users ?? []
  const error = query.error?.message || null

  const getUsersByPlan = useCallback(
    (planSlug: string): SuperAdminUser[] => {
      return users.filter(user => user.plan_slug === planSlug)
    },
    [users]
  )

  const getUsersByStatus = useCallback(
    (status: string): SuperAdminUser[] => {
      return users.filter(user => user.subscription_status === status)
    },
    [users]
  )

  const getTrialUsers = useCallback((): SuperAdminUser[] => {
    return users.filter(user => user.is_trial)
  }, [users])

  const getNewUsers = useCallback(
    (hours = DEFAULT_NEW_USER_WINDOW_HOURS): SuperAdminUser[] => {
      const cutoff = Date.now() - hours * 60 * 60 * 1000
      return users.filter(user => new Date(user.created_at).getTime() > cutoff)
    },
    [users]
  )

  const searchUsers = useCallback(
    (searchQuery: string): SuperAdminUser[] => {
      if (!searchQuery.trim()) {
        return users
      }

      const searchTerm = searchQuery.toLowerCase()
      return users.filter(
        user =>
          user.email.toLowerCase().includes(searchTerm) ||
          user.full_name.toLowerCase().includes(searchTerm) ||
          user.plan_name.toLowerCase().includes(searchTerm)
      )
    },
    [users]
  )

  const getUserById = useCallback(
    (id: string): SuperAdminUser | undefined => {
      return users.find(user => user.id === id)
    },
    [users]
  )

  const refreshUsers = useCallback(async () => {
    try {
      await query.refetch()
      toast.success('Users data refreshed', { duration: 3000 })
    } catch (error) {
      toast.error('Failed to refresh users', {
        description: error instanceof Error ? error.message : 'Unknown error',
      })
    }
  }, [query])

  return {
    users,
    stats,
    newUsers,
    loading: query.isPending,
    error,
    isError: query.isError,
    isFetching: query.isFetching,
    getUsersByPlan,
    getUsersByStatus,
    getTrialUsers,
    getNewUsers,
    searchUsers,
    getUserById,
    refreshUsers,

    refetch: query.refetch,
  }
}
