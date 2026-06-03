import { useMutation } from '@tanstack/react-query'
import { registerWithCredentials } from '../api/registerWithCredentials'
import type { RegisterCredentials, RegisterResponse } from '../types'

const REGISTER_RETRY_COUNT = 1

export function useRegisterMutation() {
  return useMutation<RegisterResponse, Error, RegisterCredentials>({
    mutationFn: registerWithCredentials,
    retry: REGISTER_RETRY_COUNT,
  })
}
