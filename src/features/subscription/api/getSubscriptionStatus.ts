import { apiInstance } from '@/lib/axios'
import { SubscriptionStatus } from '../types'

const SUBSCRIPTION_STATUS_ENDPOINT = '/api/subscription/status'

export interface GetSubscriptionStatusParams {
  userId: string
}

export async function getSubscriptionStatus(
  params: GetSubscriptionStatusParams
): Promise<SubscriptionStatus> {
  const userId = params.userId?.trim()
  if (!userId) {
    throw new Error('User ID is required')
  }

  const { data } = await apiInstance.get<SubscriptionStatus>(
    SUBSCRIPTION_STATUS_ENDPOINT,
    { params: { userId } }
  )

  return data
}
