import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createPayment } from '../api/createPayment'
import { handleApiError, subscriptionKeys } from '@/features/common'
import { CreatePaymentParams, CreatePaymentResponse, PlanSlug } from '../types'
import { toast } from 'sonner'

const UNAUTHENTICATED_MESSAGE = 'User not authenticated'

export function useCreatePayment() {
  const queryClient = useQueryClient()

  return useMutation<CreatePaymentResponse, Error, CreatePaymentParams>({
    mutationFn: createPayment,
    onSuccess: (data) => {
      if (data.isTimeout) {
        toast.warning(data.userMessage || 'Payment is being processed...')
      } else if (data.invoice) {
        toast.success('Payment created successfully!')
      }

      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.all })
    },
    onError: (error) => {
      handleApiError(error, 'Failed to create payment')
    },
  })
}

export function useCreatePaymentWithUserId(userId: string | undefined) {
  const mutation = useCreatePayment()

  const createPaymentForPlan = async (planSlug: PlanSlug) => {
    if (!userId) {
      toast.error(UNAUTHENTICATED_MESSAGE)
      throw new Error(UNAUTHENTICATED_MESSAGE)
    }

    return mutation.mutateAsync({ userId, planSlug })
  }

  return {
    ...mutation,
    createPaymentForPlan,
  }
}
