export type WithdrawalId = string
export type UserId = string
export type WithdrawalTimestamp = string
export type NullableString = string | null
export type WithdrawalStatus = 'pending' | 'approved' | 'completed' | 'rejected'
export type UpdatableWithdrawalStatus = Exclude<WithdrawalStatus, 'pending'>

export interface ProfileSummary {
  full_name: string
  email: string
}

export interface WithdrawalWithProfile {
  id: WithdrawalId
  user_id: UserId
  amount: number
  net_amount: number
  admin_fee: number
  bank_name: string
  account_number: string
  account_name: string
  reference_number: NullableString
  status: WithdrawalStatus
  notes: NullableString
  rejection_reason: NullableString
  processed_by: NullableString
  created_at: WithdrawalTimestamp
  updated_at: WithdrawalTimestamp
  processed_at: NullableString
  profiles: ProfileSummary
  processed_by_profile?: ProfileSummary | null
}

export interface WithdrawalPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface WithdrawalListResult {
  success: true
  withdrawals: WithdrawalWithProfile[]
  pagination: WithdrawalPagination
}

export interface UpdateWithdrawalStatusParams {
  withdrawalId: WithdrawalId
  status: UpdatableWithdrawalStatus
  processedBy: UserId
  notes?: string
  rejectionReason?: string
}

export interface UpdateWithdrawalStatusResult {
  success: boolean
  message?: string
  withdrawal?: WithdrawalWithProfile
  error?: string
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
  totalRevenue?: number
  availableRevenue?: number
}

export interface WithdrawalStatsResult {
  success: true
  stats: WithdrawalStats
}
