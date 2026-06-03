import { apiInstance } from '@/lib/axios'

const SUBSCRIPTION_HISTORY_ENDPOINT = '/api/subscription/history'
const DEFAULT_PAGE = 1
const DEFAULT_STATUS = 'all'

export interface SubscriptionHistoryItem {
  id: string
  invoice: string
  gateway_invoice: string
  plan_name: string
  plan_slug: string
  amount: number
  fee: number
  total: number
  status: string
  payment_gateway: string
  payment_method: string
  created_at: string
  completed_at: string | null
}

export interface SubscriptionHistoryPagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasMore: boolean
}

export interface GetSubscriptionHistoryParams {
  page?: number
  status?: string
}

export interface GetSubscriptionHistoryResponse {
  success: boolean
  history: SubscriptionHistoryItem[]
  pagination: SubscriptionHistoryPagination
}

export async function getSubscriptionHistory(
  params: GetSubscriptionHistoryParams = {}
): Promise<GetSubscriptionHistoryResponse> {
  const page = Number.isFinite(params.page) ? Math.max(1, Math.floor(params.page as number)) : DEFAULT_PAGE
  const status = params.status?.trim() || DEFAULT_STATUS

  const { data } = await apiInstance.get<GetSubscriptionHistoryResponse>(
    SUBSCRIPTION_HISTORY_ENDPOINT,
    { params: { page, status } }
  )

  return data
}
