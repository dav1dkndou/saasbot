import { apiInstance } from '@/lib/axios'
import type { OrderDetailResponse } from '@/types/api'

const ORDER_DETAIL_ENDPOINT_BASE = '/api/orders'
const FETCH_ORDER_DETAIL_ERROR_MESSAGE = 'Failed to fetch order details'

function buildOrderDetailEndpoint(orderId: string): string {
  return `${ORDER_DETAIL_ENDPOINT_BASE}/${orderId}`
}

function ensureOrderDetailSuccess(data: OrderDetailResponse): OrderDetailResponse {
  if (!data.success) {
    throw new Error(data.error || FETCH_ORDER_DETAIL_ERROR_MESSAGE)
  }

  return data
}

export async function fetchOrderDetail(orderId: string): Promise<OrderDetailResponse> {
  const endpoint = buildOrderDetailEndpoint(orderId)
  const { data } = await apiInstance.get<OrderDetailResponse>(endpoint)
  return ensureOrderDetailSuccess(data)
}
