import { useMutation } from '@tanstack/react-query'
import { activateAutoTrial, type AutoTrialResponse } from '../api/autoTrial'

const AUTO_TRIAL_RETRY_COUNT = 0

export function useAutoTrialMutation() {
  return useMutation<AutoTrialResponse, Error, void>({
    mutationFn: () => activateAutoTrial(),
    retry: AUTO_TRIAL_RETRY_COUNT
  })
}
