export type NullablePaymentLink = string | null
export type PaymentTimestamp = string

export interface PaymentLinkFields {
  qr_url?: string
  qr_link?: string
  payment_link?: string
}

export interface PaymentIdentifierFields {
  invoice?: string
  trx_id?: string
  transaction_id?: string
}

export interface PaymentExpiryFields {
  expires_at?: PaymentTimestamp
  expired_at?: PaymentTimestamp
}

export interface PaymentErrorFields {
  error?: string
  userMessage?: string
}

export interface PaymentRetryFlags {
  fallback?: boolean
  retry?: boolean
  isTimeout?: boolean
}

export interface SubscriptionPayment {
  qr_link: NullablePaymentLink
  qr_url: NullablePaymentLink
  payment_link: NullablePaymentLink
  expires_at: PaymentTimestamp
  expired_at: PaymentTimestamp
}

export interface CreatePaymentResponse
  extends PaymentRetryFlags,
  PaymentIdentifierFields,
  PaymentLinkFields,
  PaymentExpiryFields,
  PaymentErrorFields {
  success: boolean
}
