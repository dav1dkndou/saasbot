'use client'

import { useQuery } from '@tanstack/react-query'
import {
  getSubscriptionHistory,
  GetSubscriptionHistoryParams,
} from '../api/getSubscriptionHistory'

const DEFAULT_PAGE = 1
const DEFAULT_STATUS = 'all'
const SUBSCRIPTION_HISTORY_STALE_TIME_MS = 90_000
const SUBSCRIPTION_HISTORY_GC_TIME_MS = 5 * 60_000

const normalizeHistoryParams = (
  params: GetSubscriptionHistoryParams
): Required<GetSubscriptionHistoryParams> => {
  const page = Number.isFinite(params.page) ? Math.max(1, Math.floor(params.page as number)) : DEFAULT_PAGE
  const status = params.status?.trim() || DEFAULT_STATUS

  return { page, status }
}

export const subscriptionHistoryKeys = {
  all: ['subscription-history'] as const,
  list: (params: Required<GetSubscriptionHistoryParams>) =>
    [...subscriptionHistoryKeys.all, params.page, params.status] as const,
}

export function useSubscriptionHistory(params: GetSubscriptionHistoryParams = {}) {
  const normalizedParams = normalizeHistoryParams(params)

  return useQuery({
    queryKey: subscriptionHistoryKeys.list(normalizedParams),
    queryFn: () => getSubscriptionHistory(normalizedParams),
    staleTime: SUBSCRIPTION_HISTORY_STALE_TIME_MS,
    gcTime: SUBSCRIPTION_HISTORY_GC_TIME_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}
