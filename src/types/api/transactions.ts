import { PaginationMeta } from './base'

export type TransactionStatus = 'pending' | 'completed' | 'cancelled' | 'failed'
export type TransactionTimestamp = string
export type TransactionType = string

export interface ApiErrorResponse {
  success: boolean
  error?: string
}

export interface PaginatedDataResponse<T> {
  success: boolean
  data: T[]
  pagination: PaginationMeta
}

export interface Transaction {
  id: string
  order_id?: string
  telegram_user_id: number
  customer_name: string
  amount: number
  status: TransactionStatus
  type: TransactionType
  payment_method?: string
  created_at: TransactionTimestamp
  updated_at: TransactionTimestamp
}

export type TransactionsResponse = PaginatedDataResponse<Transaction>

export interface TransactionReviewResponse extends ApiErrorResponse {
  message?: string
}
