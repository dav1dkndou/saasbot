import { apiInstance } from '@/lib/axios'
import { ApiResponse } from '@/types/global'
import { SuperAdminTransactionsResponse } from '../types'

interface FetchTransactionsParams {
  page?: number
  limit?: number
  status?: string
  search?: string
  payment_method?: string
  date_range?: string
}

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 25

function createFallbackTransactions(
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

export async function fetchSuperAdminTransactions(
  params?: FetchTransactionsParams
): Promise<SuperAdminTransactionsResponse> {
  const response = await apiInstance.get<ApiResponse<SuperAdminTransactionsResponse>>(
    '/api/super-admin/transactions',
    { params }
  )

  if (!response.data.success) {
    throw new Error('Failed to fetch transactions')
  }

  return response.data.data ?? createFallbackTransactions(params)
}
