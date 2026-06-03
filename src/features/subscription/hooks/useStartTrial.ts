import { useMutation, useQueryClient } from '@tanstack/react-query'
import { startTrial } from '../api'
import { handleApiError, subscriptionKeys } from '@/features/common'
import { PlanSlug, StartTrialParams, StartTrialResponse } from '../types'
import { toast } from 'sonner'

const UNAUTHENTICATED_MESSAGE = 'User not authenticated'

export function useStartTrial() {
  const queryClient = useQueryClient()

  return useMutation<StartTrialResponse, Error, StartTrialParams>({
    mutationFn: startTrial,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.all })
      toast.success(data.message || 'Trial started successfully!')
    },
    onError: (error) => {
      handleApiError(error, 'Failed to start trial')
    },
  })
}

export function useStartTrialWithUserId(userId: string | undefined) {
  const mutation = useStartTrial()

  const startTrialForPlan = async (planSlug: PlanSlug) => {
    if (!userId) {
      toast.error(UNAUTHENTICATED_MESSAGE)
      throw new Error(UNAUTHENTICATED_MESSAGE)
    }

    return mutation.mutateAsync({ userId, planSlug })
  }

  return {
    ...mutation,
    startTrialForPlan,
  }
}
