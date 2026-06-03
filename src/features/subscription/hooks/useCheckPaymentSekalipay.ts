'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  checkPaymentSekalipay,
  CheckPaymentSekalipayParams,
} from '../api/checkPaymentSekalipay'
import { toast } from 'sonner'

const SUBSCRIPTION_QUERY_KEY = ['subscription'] as const
const SUBSCRIPTION_INVOICE_QUERY_KEY = ['subscription-invoice'] as const

export function useCheckPaymentSekalipay() {
  const queryClient = useQueryClient()

  const invalidateSubscriptionQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SUBSCRIPTION_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: SUBSCRIPTION_INVOICE_QUERY_KEY }),
    ])
  }

  return useMutation({
    mutationFn: (params: CheckPaymentSekalipayParams) =>
      checkPaymentSekalipay(params),
    onSuccess: async (data) => {
      if (data.subscription_activated) {
        toast.success('Payment verified!', {
          description: data.message || 'Subscription activated successfully',
        })

        await invalidateSubscriptionQueries()
      } else {
        toast.info('Payment Status', {
          description: data.message || 'Payment is still pending',
        })
      }
    },
    onError: (error: Error) => {
      toast.error('Check Failed', {
        description: error.message || 'Failed to check payment status',
      })
    },
  })
}
