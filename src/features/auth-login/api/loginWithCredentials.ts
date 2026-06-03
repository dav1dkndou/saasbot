import { apiInstance } from '@/lib/axios'
import type { LoginCredentials, LoginResponse } from '../types'

interface LoginApiResponse {
  success: boolean
  data: LoginResponse
  message?: string
}

const LOGIN_ENDPOINT = '/api/auth/login'
const LOGIN_FAILED_MESSAGE = 'Login failed'

const assertLoginSuccess = (response: LoginApiResponse): LoginResponse => {
  if (!response.success) {
    throw new Error(response.message || LOGIN_FAILED_MESSAGE)
  }

  return response.data
}

export async function loginWithCredentials(
  credentials: LoginCredentials
): Promise<LoginResponse> {
  const { data } = await apiInstance.post<LoginApiResponse>(LOGIN_ENDPOINT, credentials)
  return assertLoginSuccess(data)
}
