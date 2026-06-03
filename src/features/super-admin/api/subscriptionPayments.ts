import { apiInstance } from '@/lib/axios'

export interface CheckPaymentResponse {
  is_completed: boolean
  payment_status: string
  invoice?: string
  [key: string]: unknown
}

export interface ForceCompleteResponse {
  success: boolean
  message?: string
  error?: string
  invoice?: string
  [key: string]: unknown
}

function normalizeText(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export async function checkSubscriptionPayment(invoice: string): Promise<CheckPaymentResponse> {
  const { data } = await apiInstance.post<CheckPaymentResponse>(
    '/api/subscription/check-payment',
    { invoice: normalizeText(invoice) ?? '' }
  )
  return data
}

export async function forceCompleteSubscriptionPayment(
  invoice: string,
  reason: string,
  adminNote?: string
): Promise<ForceCompleteResponse> {
  const { data } = await apiInstance.post<ForceCompleteResponse>(
    '/api/subscription/force-complete',
    {
      invoice: normalizeText(invoice) ?? '',
      reason: normalizeText(reason) ?? '',
      adminNote: normalizeText(adminNote),
    }
  )
  return data
}
