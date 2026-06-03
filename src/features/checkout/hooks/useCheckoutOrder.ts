import { useQuery } from '@tanstack/react-query'
import { fetchCheckoutOrder } from '../api/fetchCheckoutOrder'

const CHECKOUT_QUERY_BASE_KEY = 'checkout'
const CHECKOUT_REFETCH_INTERVAL_MS = 5000

const createCheckoutOrderQueryKey = (invoice: string) => {
  return [CHECKOUT_QUERY_BASE_KEY, invoice] as const
}

export function useCheckoutOrder(invoice: string) {
  return useQuery({
    queryKey: createCheckoutOrderQueryKey(invoice),
    queryFn: () => fetchCheckoutOrder(invoice),
    refetchInterval: CHECKOUT_REFETCH_INTERVAL_MS,
    enabled: Boolean(invoice),
  })
}
