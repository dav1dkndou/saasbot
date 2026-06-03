'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { fetchActivityLogs } from '../api/fetchActivityLogs'
import { ActivityFilters, ActivityLogsResponse } from '../types'

const QUERY_KEYS = {
  logsFiltered: (params?: UseActivityLogsParams) => ['activity-logs', params] as const,
}

interface UseActivityLogsParams extends Partial<ActivityFilters> {
  page?: number
  limit?: number
}

const DEFAULT_ACTIVITY_LOGS: ActivityLogsResponse = {
  logs: [],
  pagination: {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false,
  },
  filters: {
    actions: [],
    resourceTypes: [],
  },
}

export function useActivityLogs(params?: UseActivityLogsParams) {
  const query = useQuery({
    queryKey: QUERY_KEYS.logsFiltered(params),
    queryFn: () => fetchActivityLogs(params),
    staleTime: 2 * 60 * 1000,
    gcTime: Math.max(CACHE_TIME, 10 * 60 * 1000),
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    placeholderData: keepPreviousData,
  })

  return {
    data: query.data ?? DEFAULT_ACTIVITY_LOGS,
    isLoading: query.isPending,
    error: query.error?.message || null,
    refetch: query.refetch,
  }
}
