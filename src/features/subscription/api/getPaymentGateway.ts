import { apiInstance } from '@/lib/axios'
import { PaymentGatewayResponse } from '../types'

const PAYMENT_GATEWAY_ENDPOINT = '/api/settings/payment-gateway'
const DEFAULT_PAYMENT_GATEWAY: PaymentGatewayResponse = { gateway: 'sakurupiah' }

export async function getPaymentGateway(): Promise<PaymentGatewayResponse> {
  try {
    const { data } = await apiInstance.get<PaymentGatewayResponse>(PAYMENT_GATEWAY_ENDPOINT)

    if (data.gateway === 'sekalipay' || data.gateway === 'sakurupiah') {
      return data
    }

    return DEFAULT_PAYMENT_GATEWAY
  } catch {
    return DEFAULT_PAYMENT_GATEWAY
  }
}
