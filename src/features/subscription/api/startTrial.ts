import { apiInstance } from '@/lib/axios'
import { StartTrialParams, StartTrialResponse } from '../types'

const START_TRIAL_ENDPOINT = '/api/subscription/start-trial'

export async function startTrial(params: StartTrialParams): Promise<StartTrialResponse> {
  const userId = params.userId.trim()
  const planSlug = params.planSlug.trim()

  if (!userId) {
    throw new Error('User ID is required')
  }

  if (!planSlug) {
    throw new Error('Plan slug is required')
  }

  const { data } = await apiInstance.post<StartTrialResponse>(
    START_TRIAL_ENDPOINT,
    {
      userId,
      planSlug
    }
  )

  return data
}
