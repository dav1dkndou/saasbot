import { useMutation, useQueryClient } from '@tanstack/react-query'
import { upgradePlan } from '../api'
import { handleApiError, subscriptionKeys } from '@/features/common'
import { PlanSlug, UpgradePlanParams, UpgradePlanResponse } from '../types'
import { toast } from 'sonner'

const UNAUTHENTICATED_MESSAGE = 'User not authenticated'

export function useUpgradePlan() {
  const queryClient = useQueryClient()

  return useMutation<UpgradePlanResponse, Error, UpgradePlanParams>({
    mutationFn: upgradePlan,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.all })
      toast.success(data.message || 'Plan upgraded successfully!')
    },
    onError: (error) => {
      handleApiError(error, 'Failed to upgrade plan')
    },
  })
}

export function useUpgradePlanWithUserId(userId: string | undefined) {
  const mutation = useUpgradePlan()

  const upgradeToPlan = async (newPlanSlug: PlanSlug, paymentVerified = false) => {
    if (!userId) {
      toast.error(UNAUTHENTICATED_MESSAGE)
      throw new Error(UNAUTHENTICATED_MESSAGE)
    }

    return mutation.mutateAsync({ userId, newPlanSlug, paymentVerified })
  }

  return {
    ...mutation,
    upgradeToPlan,
  }
}
