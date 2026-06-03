export type WebhookStatus = 'pending' | 'paid' | 'success' | 'completed' | 'expired' | 'failed'
export type OrderPaymentStatus = 'pending' | 'paid' | 'completed' | 'refunded' | 'failed'
export type OrderStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled'
export type TransactionReferenceType = 'order' | 'top_up'

export interface WebhookPayload {
  invoice: string
  merchant_ref_id?: string
  ref_id?: string
  status: WebhookStatus
  amount: number
}

export interface WebhookTransactionMetadata {
  transaction_type?: string
  is_subscription?: boolean
  payment_status?: 'pending' | 'completed' | 'failed'
  completed_at?: string
  notification_sent?: boolean
  webhook_data?: WebhookPayload
  [key: string]: unknown
}

export interface WebhookTransaction {
  id: string
  customer_id?: string
  reference_id: string
  reference_type: TransactionReferenceType
  amount: number
  metadata: WebhookTransactionMetadata
}

export interface WebhookOrder {
  id: string
  store_id: string
  user_id: string
  user_name: string
  total_amount: number
  payment_status: OrderPaymentStatus | string
  status: OrderStatus | string
  metadata: Record<string, unknown>
  created_at: string
}

export interface WebhookCustomer {
  id: string
  balance: number
  telegram_id: string
}

export interface WebhookProcessResult {
  success: boolean
  message: string
  order_id?: string
  amount?: number
  new_balance?: number
  invoice?: string
  error?: string
}

export type TransactionType =
  | 'product_purchase'
  | 'balance_topup'
  | 'subscription_payment'

export interface SubscriptionActivationData {
  userId: string
  planSlug: string
  transactionId: string
  invoice: string
  amount: number
}
