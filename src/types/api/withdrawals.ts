export type WithdrawalStatus = 'pending' | 'approved' | 'completed' | 'rejected'
export type WithdrawalTimestamp = string

export interface ApiErrorResponse {
  error?: string
}

export interface ApiDataResponse<T> extends ApiErrorResponse {
  success: boolean
  data: T
}

export interface WithdrawHistory {
  id: string
  amount: number
  admin_fee: number
  net_amount: number
  bank_name: string
  account_number: string
  account_name: string
  status: WithdrawalStatus
  requested_at: WithdrawalTimestamp
  processed_at?: WithdrawalTimestamp
  completed_at?: WithdrawalTimestamp
  reference_number?: string
  rejection_reason?: string
}

export type WithdrawHistoryResponse = ApiDataResponse<WithdrawHistory[]>

export interface WithdrawStats {
  totalRevenue: number
  availableRevenue: number
  totalWithdrawn: number
  pendingWithdraw: number
}

export type WithdrawStatsResponse = ApiDataResponse<WithdrawStats>

export interface CreateWithdrawalResponse extends ApiErrorResponse {
  success: boolean
  message?: string
  withdrawal_id?: string
}
