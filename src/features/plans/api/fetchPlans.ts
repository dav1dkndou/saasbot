import { apiInstance } from '@/lib/axios';
import type { FetchPlansParams, SubscriptionPlan } from '../types';

type FetchPlansResponse = {
  success: boolean;
  plans?: SubscriptionPlan[];
};

const PLANS_ENDPOINT = '/api/plans';
const FETCH_PLANS_ERROR_MESSAGE = 'Failed to fetch plans';

function extractPlans(data: FetchPlansResponse): SubscriptionPlan[] {
  if (!data.success) {
    throw new Error(FETCH_PLANS_ERROR_MESSAGE);
  }

  return data.plans || [];
}

export async function fetchPlans(params?: FetchPlansParams): Promise<SubscriptionPlan[]> {
  const { data } = await apiInstance.get<FetchPlansResponse>(PLANS_ENDPOINT, { params });
  return extractPlans(data);
}
