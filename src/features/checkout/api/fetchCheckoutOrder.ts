import { apiInstance } from '@/lib/axios'
import { CheckoutResponse } from '../types'

const CHECKOUT_ENDPOINT = '/api/checkout'
const FALLBACK_FETCH_ORDER_ERROR = 'Failed to fetch order'

const toCheckoutOrderUrl = (invoice: string): string => {
  return `${CHECKOUT_ENDPOINT}/${invoice}`
}

const assertCheckoutSuccess = (response: CheckoutResponse): void => {
  if (!response.success) {
    throw new Error(response.error || FALLBACK_FETCH_ORDER_ERROR)
  }
}

export async function fetchCheckoutOrder(invoice: string): Promise<CheckoutResponse> {
  const { data } = await apiInstance.get<CheckoutResponse>(toCheckoutOrderUrl(invoice))
  assertCheckoutSuccess(data)
  return data
}
