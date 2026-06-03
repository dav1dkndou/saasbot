'use client'

import { useQuery } from '@tanstack/react-query'
import { fetchSuperAdminStats } from '../api/fetchStats'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'

const QUERY_KEYS = {
  STATS: ['super-admin-stats'] as const,
}

const DEFAULT_STATS = {
  totalUsers: 0,
  activeUsers: 0,
  newUsersToday: 0,
  totalRevenue: 0,
}

export function useSuperAdminStats() {
  const query = useQuery({
    queryKey: QUERY_KEYS.STATS,
    queryFn: fetchSuperAdminStats,
    staleTime: 60 * 1000,
    gcTime: CACHE_TIME,
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  return {
    stats: query.data ?? DEFAULT_STATS,
    isLoading: query.isPending,
    error: query.error?.message || null,
    refetch: query.refetch,
  }
}
