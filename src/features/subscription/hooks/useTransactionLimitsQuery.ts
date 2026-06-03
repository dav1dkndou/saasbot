import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { checkTransactionLimit } from '../api/checkTransactionLimit'
import { getTransactionLimits } from '../api/getTransactionLimits'
import { subscriptionKeys } from '@/features/common'
import { TransactionCheckResult, TransactionLimitsData } from '../types'

const TRANSACTION_LIMITS_RETRY_COUNT = 2

interface CheckTransactionLimitParams {
  userId: string
  action: string
}

export function useTransactionLimitsQuery(userId: string | undefined) {
  const normalizedUserId = userId?.trim()
  const isEnabled = Boolean(normalizedUserId)

  return useQuery<TransactionLimitsData>({
    queryKey: subscriptionKeys.transactionLimits(normalizedUserId),
    queryFn: () => getTransactionLimits(normalizedUserId || ''),
    enabled: isEnabled,
    retry: TRANSACTION_LIMITS_RETRY_COUNT,
  })
}

export function useCheckTransactionLimit() {
  const queryClient = useQueryClient()

  return useMutation<TransactionCheckResult, Error, CheckTransactionLimitParams>({
    mutationFn: (params) => checkTransactionLimit(params),
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({
        queryKey: subscriptionKeys.transactionLimits(variables.userId),
      })
    },
  })
}
