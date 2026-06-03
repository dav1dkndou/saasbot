import { apiInstance } from '@/lib/axios'
import { SubscriptionInvoiceResponse } from '../types'

const SUBSCRIPTION_INVOICE_ENDPOINT = '/api/subscription/invoice'

export async function fetchSubscriptionInvoice(invoice: string): Promise<SubscriptionInvoiceResponse> {
  const encodedInvoice = encodeURIComponent(invoice)
  const { data } = await apiInstance.get<SubscriptionInvoiceResponse>(
    `${SUBSCRIPTION_INVOICE_ENDPOINT}/${encodedInvoice}`
  )

  if (!data.success) {
    throw new Error(data.error || 'Failed to fetch subscription invoice')
  }

  return data
}
