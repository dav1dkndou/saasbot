import { updateUserPassword } from '@/lib/password-reset-utils'
import type { ResetPasswordRequest, ResetPasswordResponse } from '../types'

const getPasswordFromRequest = (payload: ResetPasswordRequest): string => {
  return payload.password
}

export async function updateUserPasswordApi(
  payload: ResetPasswordRequest
): Promise<ResetPasswordResponse> {
  return updateUserPassword(getPasswordFromRequest(payload))
}
