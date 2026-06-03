import { apiInstance } from '@/lib/axios'
import type { ApiResponse } from '@/types/global'
import type { ForgotPasswordRequest, ForgotPasswordResponse } from '../types'

const FORGOT_PASSWORD_ENDPOINT = '/api/auth/forgot-password'
const DEFAULT_FORGOT_PASSWORD_ERROR = 'Failed to send password reset email'

const assertForgotPasswordSuccess = (response: ApiResponse<ForgotPasswordResponse>) => {
  if (!response.success) {
    throw new Error(response.message || DEFAULT_FORGOT_PASSWORD_ERROR)
  }
}

export async function sendForgotPasswordEmail(
  payload: ForgotPasswordRequest
): Promise<ForgotPasswordResponse> {
  const { data } = await apiInstance.post<ApiResponse<ForgotPasswordResponse>>(FORGOT_PASSWORD_ENDPOINT, payload)

  assertForgotPasswordSuccess(data)

  return data.data
}
