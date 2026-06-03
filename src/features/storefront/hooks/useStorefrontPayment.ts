import { useQuery } from '@tanstack/react-query'
import { storefrontKeys } from '@/features/common'

const POLLING_INTERVAL_MS = 5000
const TERMINAL_PAYMENT_STATUSES = new Set(['paid', 'completed', 'success', 'failed', 'cancelled'])
const FETCH_ERROR_MESSAGE = 'Failed to fetch payment'
const STORE_PAYMENT_ENDPOINT = '/api/storefront/orders'

interface PaymentData {
  id: string
  invoice: string
  store_name: string
  customer_email: string
  total_amount: number
  payment_fee: number
  total_with_fee: number
  payment_status: string
  payment_method: string
  items: Array<{
    name: string
    quantity: number
    price: number
    total: number
  }>
  qr_link: string | null
  payment_link: string | null
  expired_at: string
}

interface PaymentResponse {
  success: boolean
  payment: PaymentData
  error?: string
}

function normalizeOrderId(orderId: string): string {
  const normalizedOrderId = orderId.trim()
  if (!normalizedOrderId) {
    throw new Error('orderId is required')
  }

  return normalizedOrderId
}

function isTerminalStatus(status?: string): boolean {
  if (!status) {
    return false
  }

  return TERMINAL_PAYMENT_STATUSES.has(status.toLowerCase())
}

async function parsePaymentResponse(response: Response): Promise<PaymentResponse> {
  const data = (await response.json()) as PaymentResponse

  if (!response.ok || !data.success) {
    throw new Error(data.error || FETCH_ERROR_MESSAGE)
  }

  return data
}

async function fetchStorefrontPayment(orderId: string): Promise<PaymentResponse> {
  const normalizedOrderId = normalizeOrderId(orderId)
  const response = await fetch(`${STORE_PAYMENT_ENDPOINT}/${encodeURIComponent(normalizedOrderId)}/payment`)
  return parsePaymentResponse(response)
}

export function useStorefrontPayment(orderId: string) {
  return useQuery({
    queryKey: storefrontKeys.payment(orderId),
    queryFn: () => fetchStorefrontPayment(orderId),
    enabled: !!orderId,
    refetchInterval: (query) => {
      const data = query.state.data
      if (!data) {
        return POLLING_INTERVAL_MS
      }

      const status = data.payment?.payment_status
      if (isTerminalStatus(status)) {
        return false
      }

      return POLLING_INTERVAL_MS
    }
  })
}
