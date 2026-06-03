export type InvoiceId = string
export type IsoDateString = string
export type CurrencyCode = string
export type PercentageString = string

export type CheckoutOrderStatus = 'pending' | 'confirmed' | 'processing' | 'completed' | 'cancelled' | string
export type CheckoutPaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | string

export interface PaymentInfo {
  invoice: InvoiceId
  ref_id: string
  qr_link: string
  payment_link: string
  expires_at: IsoDateString
  customer_fee: number
  fee_percentage: PercentageString
}

export interface StoreInfo {
  name: string
  slug: string
  logo_url: string | null
}

export interface OrderData {
  id: string
  store: StoreInfo
  total_amount: number
  customer_fee: number
  fee_percentage: PercentageString
  total_with_fee: number
  currency: CurrencyCode
  status: CheckoutOrderStatus
  payment_status: CheckoutPaymentStatus
  payment_method: string
  created_at: IsoDateString
  payment: PaymentInfo
  is_expired: boolean
}

export interface CheckoutResponse {
  success: boolean
  order: OrderData
  error?: string
}
