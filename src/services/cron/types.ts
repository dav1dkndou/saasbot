export type IsoDateTimeString = string
export type CronDetailStatus = 'success' | 'error' | 'skipped'
export type AccountDetailStatus = 'expired' | 'error'

export interface CronJobResult {
  total_checked: number
  processed: number
  errors: number
  details: CronJobDetail[]
}

export interface CronJobDetail {
  id: string
  status: CronDetailStatus
  message?: string
  error?: string
}

export interface ExpiredOrdersResult {
  orders: CronJobResult
  topups: CronJobResult
  checked_at: IsoDateTimeString
}

export interface PendingPaymentsResult {
  total_checked: number
  completed_found: number
  processed_successfully: number
  errors: number
  details: PaymentCheckDetail[]
  checked_at: IsoDateTimeString
}

export interface PaymentCheckDetail {
  order_id: string
  invoice?: string
  status: string
  payment_status?: string
  message?: string
  error?: string
  reason?: string
}

export interface ExpiredAccountsResult {
  total_checked: number
  expired_count: number
  updated_count: number
  errors: number
  details: AccountDetail[]
}

export interface AccountDetail {
  account_id: string
  product_id: string
  status: AccountDetailStatus
  expired_date?: string
  error?: string
}
