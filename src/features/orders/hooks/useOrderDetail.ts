import { useQuery } from '@tanstack/react-query'
import { fetchOrderDetail } from '../api/fetchOrderDetail'

const ORDER_QUERY_KEY = 'order'

function createOrderDetailQueryKey(orderId: string) {
  return [ORDER_QUERY_KEY, orderId] as const
}

function isOrderDetailQueryEnabled(orderId: string): boolean {
  return Boolean(orderId)
}

export function useOrderDetail(orderId: string) {
  return useQuery({
    queryKey: createOrderDetailQueryKey(orderId),
    queryFn: () => fetchOrderDetail(orderId),
    enabled: isOrderDetailQueryEnabled(orderId),
  })
}
