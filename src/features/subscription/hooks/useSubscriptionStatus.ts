import { useQuery } from '@tanstack/react-query'
import { getSubscriptionStatus } from '../api/getSubscriptionStatus'
import { subscriptionKeys } from '@/features/common'
import { SubscriptionStatus } from '../types'

const SUBSCRIPTION_STATUS_RETRY_COUNT = 2
const SUBSCRIPTION_STATUS_STALE_TIME_MS = 90_000
const SUBSCRIPTION_STATUS_GC_TIME_MS = 5 * 60_000

export function useSubscriptionStatus(userId: string | undefined) {
  const normalizedUserId = userId?.trim()
  const isEnabled = Boolean(normalizedUserId)

  return useQuery<SubscriptionStatus>({
    queryKey: subscriptionKeys.status(normalizedUserId),
    queryFn: () => getSubscriptionStatus({ userId: normalizedUserId || '' }),
    enabled: isEnabled,
    retry: SUBSCRIPTION_STATUS_RETRY_COUNT,
    staleTime: SUBSCRIPTION_STATUS_STALE_TIME_MS,
    gcTime: SUBSCRIPTION_STATUS_GC_TIME_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}
