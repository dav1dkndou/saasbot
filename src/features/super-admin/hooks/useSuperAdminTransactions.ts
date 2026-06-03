'use client'

import { useQuery } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { fetchSuperAdminTransactions } from '../api/fetchTransactions'
import { SuperAdminTransactionsResponse } from '../types'

const QUERY_KEYS = {
  TRANSACTIONS: ['super-admin-transactions'] as const,
}

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 25

function createDefaultTransactionsData(
  params?: FetchTransactionsParams
): SuperAdminTransactionsResponse {
  return {
    transactions: [],
    pagination: {
      page: params?.page ?? DEFAULT_PAGE,
      limit: params?.limit ?? DEFAULT_LIMIT,
      total_items: 0,
      total_pages: 1,
      has_next: false,
      has_prev: false,
    },
    summary: {
      total_revenue: 0,
      total_transactions: 0,
      completed_transactions: 0,
      pending_transactions: 0,
      sampled: false,
      sample_size: 0,
    },
    facets: {
      statuses: [],
      payment_methods: [],
    },
  }
}

interface FetchTransactionsParams {
  page?: number
  limit?: number
  status?: string
  search?: string
  payment_method?: string
  date_range?: string
}

export function useSuperAdminTransactions(params?: FetchTransactionsParams) {
  const query = useQuery({
    queryKey: [...QUERY_KEYS.TRANSACTIONS, params],
    queryFn: () => fetchSuperAdminTransactions(params),
    staleTime: 60 * 1000,
    gcTime: CACHE_TIME,
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  const data = query.data ?? createDefaultTransactionsData(params)

  return {
    data,
    transactions: data.transactions,
    isLoading: query.isPending,
    error: query.error?.message || null,
    refetch: query.refetch,
  }
}
