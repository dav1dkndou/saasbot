export type TransactionStatus = 'pending' | 'processing' | 'delivered' | 'completed' | 'cancelled'
export type PaymentStatus = 'pending' | 'confirmed' | 'paid' | 'failed' | 'refunded'
export type BalanceTransactionType = 'credit' | 'debit' | 'refund'
export type BalanceTransactionStatus = 'pending' | 'success' | 'failed'

export interface RefundRequest {
  transactionId: string
  userId: string
}

export interface RefundResult {
  success: boolean
  message: string
  transaction: {
    id: string
    payment_status: PaymentStatus
    refund_amount: number
  }
  customer: {
    id: string
    balance_before: number
    balance_after: number
  }
}

export interface Transaction {
  id: string
  status: TransactionStatus
  payment_status: PaymentStatus
  total_amount: number
  notes?: string
  metadata?: Record<string, unknown>
  stores: {
    user_id: string
    name: string
  }
  customers: {
    id: string
    telegram_id: string
    first_name: string
    last_name?: string
    balance: number
    bot_id: string
  } | null
}

export interface BalanceTransaction {
  id: string
  telegram_user_id: number
  type?: BalanceTransactionType
  amount: number
  balance_before?: number
  balance_after?: number
  reference_type: string | null
  reference_id: string | null
  status?: BalanceTransactionStatus
  description: string | null
  metadata?: Record<string, unknown>
  created_at: string
}

export interface TransactionListResult {
  data: BalanceTransaction[]
  total: number
  limit: number
  offset: number
}

export interface TransactionFilters {
  status?: BalanceTransactionStatus
  type?: BalanceTransactionType
}

export interface PaginationParams {
  limit: number
  offset: number
  page?: number
}

export interface RefundBalanceTransactionInput {
  customer: NonNullable<Transaction['customers']>
  transactionId: string
  refundAmount: number
  currentBalance: number
  newBalance: number
  userId: string
}
