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
    total: number
    totalPages: number
    currentPage: number
    limit: number
  }
}

export interface WithdrawalStatsResponse {
  stats: WithdrawalStats
}

const WITHDRAWALS_ENDPOINT = '/api/admin/withdrawals'

interface WithdrawalsQueryParams {
  status: string
  page: number
  limit: number
}

interface UpdateWithdrawalStatusPayload {
  withdrawalId: string
  status: string
  notes?: string
  rejectionReason?: string
  processedBy: string
}

interface UpdateWithdrawalStatusResponse {
  success: boolean
  message?: string
}

function createWithdrawalsSearchParams(params: WithdrawalsQueryParams): URLSearchParams {
  return new URLSearchParams({
    status: params.status,
    page: params.page.toString(),
    limit: params.limit.toString(),
  })
}

export async function fetchWithdrawals(params: {
  status: string
  page: number
  limit: number
}): Promise<WithdrawalsResponse> {
  const searchParams = createWithdrawalsSearchParams(params)

  const { data } = await apiInstance.get<WithdrawalsResponse>(`${WITHDRAWALS_ENDPOINT}?${searchParams}`)
  return data
}

export async function fetchWithdrawalStats(): Promise<WithdrawalStatsResponse> {
  const { data } = await apiInstance.post<WithdrawalStatsResponse>(WITHDRAWALS_ENDPOINT, {
    action: 'stats',
  })
  return data
}

export async function updateWithdrawalStatus(
  payload: UpdateWithdrawalStatusPayload
): Promise<UpdateWithdrawalStatusResponse> {
  const { data } = await apiInstance.patch<UpdateWithdrawalStatusResponse>(
    WITHDRAWALS_ENDPOINT,
    payload
  )
  return data
}
