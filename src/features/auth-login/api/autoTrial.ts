import { apiInstance } from '@/lib/axios'

export interface AutoTrialResponse {
  success: boolean
  message?: string
  trialActivated?: boolean
}

const AUTO_TRIAL_ENDPOINT = '/api/subscription/auto-trial'

const requestAutoTrialActivation = async (): Promise<AutoTrialResponse> => {
  const { data } = await apiInstance.post<AutoTrialResponse>(AUTO_TRIAL_ENDPOINT)
  return data
}

export async function activateAutoTrial(): Promise<AutoTrialResponse> {
  return requestAutoTrialActivation()
}
