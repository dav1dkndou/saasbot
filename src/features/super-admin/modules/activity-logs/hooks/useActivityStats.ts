'use client'

import { useQuery } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { fetchActivityStats } from '../api/fetchActivityLogs'
import type { ActivityStats } from '../types'

const QUERY_KEYS = {
  STATS: ['activity-stats'] as const,
}

const DEFAULT_ACTIVITY_STATS: ActivityStats = {
  today: 0,
  yesterday: 0,
  week: 0,
  month: 0,
  total: 0,
}

export function useActivityStats() {
  const query = useQuery({
    queryKey: QUERY_KEYS.STATS,
    queryFn: fetchActivityStats,
    staleTime: 5 * 60 * 1000,
    gcTime: Math.max(CACHE_TIME, 10 * 60 * 1000),
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  return {
    data: query.data ?? DEFAULT_ACTIVITY_STATS,
    isLoading: query.isPending,
    error: query.error?.message || null,
    refetch: query.refetch,
  }
}
