import type { SubscriptionLimits } from '@/features/plans/types';
import { apiInstance } from '@/lib/axios';

const SUBSCRIPTION_LIMITS_ENDPOINT = '/api/subscription/limits';
const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-cache',
} as const;

async function requestSubscriptionLimits(): Promise<SubscriptionLimits> {
  const { data } = await apiInstance.get<SubscriptionLimits>(SUBSCRIPTION_LIMITS_ENDPOINT, {
    headers: NO_CACHE_HEADERS,
  });

  return data;
}

function logSubscriptionLimitsError(error: unknown): void {
  console.error('[fetchSubscriptionLimits] Error:', error);
}

export async function fetchSubscriptionLimits(): Promise<SubscriptionLimits> {
  try {
    return await requestSubscriptionLimits();
  } catch (error) {
    logSubscriptionLimitsError(error);
    throw error;
  }
}
