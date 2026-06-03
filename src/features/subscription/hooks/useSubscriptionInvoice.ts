import { useQuery } from '@tanstack/react-query'
import { fetchSubscriptionInvoice } from '../api/fetchSubscriptionInvoice'
import { subscriptionKeys } from '@/features/common'

const INVOICE_REFETCH_INTERVAL = 5000

export function useSubscriptionInvoice(invoice: string) {
  const normalizedInvoice = invoice.trim()
  const isEnabled = normalizedInvoice.length > 0

  return useQuery({
    queryKey: subscriptionKeys.invoice(normalizedInvoice),
    queryFn: () => fetchSubscriptionInvoice(normalizedInvoice),
    refetchInterval: INVOICE_REFETCH_INTERVAL,
    enabled: isEnabled,
  })
}
