'use client'

import { useQuery } from '@tanstack/react-query'
import { apiInstance } from '@/lib/axios'
import { useAuth } from '../providers/AuthProvider'
import type { SubscriptionLimits } from '@/features/plans/types'

const SUBSCRIPTION_LIMITS_QUERY_KEY = 'subscription-limits'
const SUBSCRIPTION_LIMITS_GC_TIME = 10 * 60 * 1000
const SUBSCRIPTION_LIMITS_RETRY = 1
const SUBSCRIPTION_LIMITS_ENDPOINT = '/api/subscription/limits'

const requestSubscriptionLimits = async (): Promise<SubscriptionLimits> => {
  const { data } = await apiInstance.get<SubscriptionLimits>(SUBSCRIPTION_LIMITS_ENDPOINT, {
    headers: { 'Cache-Control': 'no-cache' }
  })

  return data
}

async function fetchSubscriptionLimits(): Promise<SubscriptionLimits> {
  return requestSubscriptionLimits()
}

export function useSubscriptionLimits() {
  const { user } = useAuth()

  const {
    data: limits,
    isLoading,
    error,
    refetch
  } = useQuery<SubscriptionLimits, Error>({
    queryKey: [SUBSCRIPTION_LIMITS_QUERY_KEY, user?.id],
    queryFn: fetchSubscriptionLimits,
    enabled: !!user,
    gcTime: SUBSCRIPTION_LIMITS_GC_TIME,
    retry: SUBSCRIPTION_LIMITS_RETRY,
    refetchOnWindowFocus: true,
    refetchOnMount: true
  })

  return {
    limits: limits || null,
    isLoading,
    error: error?.message || null,
    refetch
  }
}
