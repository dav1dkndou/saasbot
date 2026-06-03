import { apiInstance } from '@/lib/axios'
import type { ApiResponse } from '@/types/global'
import type { RegisterCredentials, RegisterResponse } from '../types'

interface RegisterPayload {
  fullName: string
  email: string
  password: string
  captchaToken: string
}

const REGISTER_ENDPOINT = '/api/auth/register'
const REGISTER_FAILED_MESSAGE = 'Registration failed'

const toRegisterPayload = (credentials: RegisterCredentials): RegisterPayload => {
  return {
    fullName: credentials.fullName,
    email: credentials.email,
    password: credentials.password,
    captchaToken: credentials.captchaToken,
  }
}

export async function registerWithCredentials(
  credentials: RegisterCredentials
): Promise<RegisterResponse> {
  const payload = toRegisterPayload(credentials)

  const response = await apiInstance.post<ApiResponse<RegisterResponse>>(REGISTER_ENDPOINT, payload)

  if (!response.data.success) {
    throw new Error(response.data.message || REGISTER_FAILED_MESSAGE)
  }

  return response.data.data
}
