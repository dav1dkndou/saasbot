import { apiInstance } from '@/lib/axios'

export interface WithdrawalRequest {
  id: string
  amount: number
  admin_fee: number
  net_amount: number
  bank_name: string
  account_number: string
  account_name: string
  status: 'pending' | 'approved' | 'completed' | 'rejected'
  requested_at: string
  processed_at?: string
  completed_at?: string
  reference_number?: string
  rejection_reason?: string
  profiles: {
    full_name: string
    email: string
  }
  processed_by_profile?: {
    full_name: string
    email: string
  }
}

export interface WithdrawalStats {
  total: number
  pending: number
  approved: number
  completed: number
  rejected: number
  totalAmount: number
  completedAmount: number
  pendingAmount: number
}

export interface WithdrawalsResponse {
  withdrawals: WithdrawalRequest[]
  pagination: {
    totalPages: number
    currentPage: number
    total: number
  }
}

export interface WithdrawalsParams {
  status?: string
  page?: number
  limit?: number
}

export interface UpdateWithdrawalPayload {
  withdrawalId: string
  status: string
  notes?: string
  rejectionReason?: string
  processedBy: string
}

const WITHDRAWALS_ENDPOINT = '/api/admin/withdrawals'

function createWithdrawalsSearchParams(params: WithdrawalsParams): URLSearchParams {
  const searchParams = new URLSearchParams()

  if (params.status) {
    searchParams.set('status', params.status)
  }

  if (params.page) {
    searchParams.set('page', params.page.toString())
  }

  if (params.limit) {
    searchParams.set('limit', params.limit.toString())
  }

  return searchParams
}

export async function fetchAdminWithdrawals(params: WithdrawalsParams): Promise<WithdrawalsResponse> {
  const searchParams = createWithdrawalsSearchParams(params)
  const response = await apiInstance.get<WithdrawalsResponse>(`${WITHDRAWALS_ENDPOINT}?${searchParams}`)
  return response.data
}

export async function fetchWithdrawalStats(): Promise<WithdrawalStats> {
  const response = await apiInstance.post<{ stats: WithdrawalStats }>(WITHDRAWALS_ENDPOINT, {
    action: 'stats',
  })
  return response.data.stats
}

export async function updateWithdrawalStatus(payload: UpdateWithdrawalPayload): Promise<void> {
  await apiInstance.patch(WITHDRAWALS_ENDPOINT, payload)
}
