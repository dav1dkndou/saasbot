import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { fetchPlanInfo } from '@/features/plans'
import type { PlanInfo } from '@/features/profile/types'

const PLAN_INFO_QUERY_KEY = 'plan-info'

const toNullablePlanInfo = (value: PlanInfo | undefined) => value || null

export function useFetchPlanInfo() {
  const { user } = useAuth()

  const {
    data: result,
    error,
    isLoading,
    refetch
  } = useQuery<PlanInfo, Error>({
    queryKey: [PLAN_INFO_QUERY_KEY, user?.id],
    queryFn: fetchPlanInfo,
    enabled: !!user,
    refetchOnMount: false
  })

  return {
    planInfo: toNullablePlanInfo(result),
    error: error || null,
    isLoading,
    refetch
  }
}
