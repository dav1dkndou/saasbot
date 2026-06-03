import { apiInstance } from '@/lib/axios'

const CHECK_PAYMENT_SEKALIPAY_ENDPOINT = '/api/subscription/check-payment-sekalipay'

export interface CheckPaymentSekalipayParams {
  invoice: string
  userId?: string
  transactionId?: string
}

export interface CheckPaymentSekalipayResponse {
  success: boolean
  subscription_activated?: boolean
  message?: string
  error?: string
}

export async function checkPaymentSekalipay(
  params: CheckPaymentSekalipayParams
): Promise<CheckPaymentSekalipayResponse> {
  const response = await apiInstance.post<CheckPaymentSekalipayResponse>(
    CHECK_PAYMENT_SEKALIPAY_ENDPOINT,
    params
  )

  const payload = response.data
  if (!payload.success) {
    throw new Error(payload.error || payload.message || 'Failed to check Sekalipay payment status')
  }

  return payload
}
