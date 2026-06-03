import { useMutation } from '@tanstack/react-query'
import { sendForgotPasswordEmail } from '../api/sendForgotPasswordEmail'
import type { ForgotPasswordRequest, ForgotPasswordResponse } from '../types'

const FORGOT_PASSWORD_RETRY_COUNT = 1

export function useForgotPasswordMutation() {
  return useMutation<ForgotPasswordResponse, Error, ForgotPasswordRequest>({
    mutationFn: sendForgotPasswordEmail,
    retry: FORGOT_PASSWORD_RETRY_COUNT
  })
}
