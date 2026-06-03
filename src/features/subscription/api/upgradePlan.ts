import { apiInstance } from '@/lib/axios'
import { UpgradePlanParams, UpgradePlanResponse } from '../types'

const UPGRADE_PLAN_ENDPOINT = '/api/subscription/upgrade'

export async function upgradePlan(params: UpgradePlanParams): Promise<UpgradePlanResponse> {
  const userId = params.userId.trim()
  const newPlanSlug = params.newPlanSlug.trim()

  if (!userId) {
    throw new Error('User ID is required')
  }

  if (!newPlanSlug) {
    throw new Error('New plan slug is required')
  }

  const { data } = await apiInstance.post<UpgradePlanResponse>(
    UPGRADE_PLAN_ENDPOINT,
    {
      userId,
      newPlanSlug,
      paymentVerified: params.paymentVerified ?? false
    }
  )

  return data
}
