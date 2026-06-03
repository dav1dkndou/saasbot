import { useQuery } from '@tanstack/react-query';
import { fetchPlans } from '../api/fetchPlans';
import type { FetchPlansParams } from '../types';

const PLANS_QUERY_KEY = 'plans';
const ONE_HOUR_IN_MS = 1000 * 60 * 60;

function createPlansQueryKey(params?: FetchPlansParams) {
  return [PLANS_QUERY_KEY, params] as const;
}

export function usePlans(params?: FetchPlansParams) {
  return useQuery({
    queryKey: createPlansQueryKey(params),
    queryFn: () => fetchPlans(params),
    gcTime: ONE_HOUR_IN_MS,
  });
}
