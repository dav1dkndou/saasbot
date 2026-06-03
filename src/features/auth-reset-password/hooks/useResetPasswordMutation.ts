'use client'

import { useMutation } from '@tanstack/react-query'
import { updateUserPasswordApi } from '../api/updateUserPassword'
import type { ResetPasswordRequest, ResetPasswordResponse } from '../types'

const RESET_PASSWORD_RETRY_COUNT = 1

export function useResetPasswordMutation() {
  return useMutation<ResetPasswordResponse, Error, ResetPasswordRequest>({
    mutationFn: updateUserPasswordApi,
    retry: RESET_PASSWORD_RETRY_COUNT,
  })
}
