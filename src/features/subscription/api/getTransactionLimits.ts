import { apiInstance } from '@/lib/axios'
import { TransactionLimitsData } from '../types'

const TRANSACTION_LIMITS_ENDPOINT = '/api/subscription/transaction-limits'

interface TransactionLimitsApiResponse extends TransactionLimitsData {
  error?: string
}

export async function getTransactionLimits(userId: string): Promise<TransactionLimitsData> {
  const normalizedUserId = userId.trim()
  if (!normalizedUserId) {
    throw new Error('User ID is required')
  }

  const { data } = await apiInstance.get<TransactionLimitsApiResponse>(
    TRANSACTION_LIMITS_ENDPOINT,
    { params: { user_id: normalizedUserId } }
  )

  if (data.error) {
    throw new Error(data.error)
  }

  return data
}
