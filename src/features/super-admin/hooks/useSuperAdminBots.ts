'use client'

import { useQuery } from '@tanstack/react-query'
import { fetchSuperAdminBots } from '../api/fetchBots'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'

const QUERY_KEYS = {
  BOTS: ['super-admin-bots'] as const,
}

interface FetchBotsParams {
  page?: number
  limit?: number
  status?: string
}

const DEFAULT_BOTS: never[] = []

export function useSuperAdminBots(params?: FetchBotsParams) {
  const query = useQuery({
    queryKey: [...QUERY_KEYS.BOTS, params],
    queryFn: () => fetchSuperAdminBots(params),
    staleTime: 60 * 1000,
    gcTime: CACHE_TIME,
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  return {
    bots: query.data ?? DEFAULT_BOTS,
    isLoading: query.isPending,
    error: query.error?.message || null,
    refetch: query.refetch,
  }
}
