import type { PlanInfo } from '@/features/profile/types';
import { apiInstance } from '@/lib/axios';

const PLAN_INFO_ENDPOINT = '/api/subscription/plan-info';
const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-cache',
} as const;

async function requestPlanInfo(): Promise<PlanInfo> {
  const { data } = await apiInstance.get<PlanInfo>(PLAN_INFO_ENDPOINT, {
    headers: NO_CACHE_HEADERS,
  });

  return data;
}

function logFetchPlanInfoError(error: unknown): void {
  console.error('[fetchPlanInfo] Error:', error);
}

export async function fetchPlanInfo(): Promise<PlanInfo> {
  try {
    return await requestPlanInfo();
  } catch (error) {
    logFetchPlanInfoError(error);
    throw error;
  }
}
