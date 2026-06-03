import { useQuery } from '@tanstack/react-query';
import { fetchSubscriptionLimits } from '../api/fetchSubscriptionLimits';

const SUBSCRIPTION_LIMITS_QUERY_KEY = ['subscription-limits'] as const;
const TEN_MINUTES_IN_MS = 1000 * 60 * 10;

export function useSubscriptionLimits() {
  return useQuery({
    queryKey: SUBSCRIPTION_LIMITS_QUERY_KEY,
    queryFn: fetchSubscriptionLimits,
    gcTime: TEN_MINUTES_IN_MS,
  });
}
