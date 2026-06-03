import { apiInstance } from '@/lib/axios'
import type { GenerateAdminCodeParams, GenerateAdminCodeResponse } from '../types'

const GENERATE_ADMIN_CODE_ENDPOINT = '/api/admin-activation/generate'

const requestGenerateAdminActivationCode = async (
  params: GenerateAdminCodeParams
): Promise<GenerateAdminCodeResponse> => {
  const { data } = await apiInstance.post<GenerateAdminCodeResponse>(GENERATE_ADMIN_CODE_ENDPOINT, params)
  return data
}

export async function generateAdminActivationCode(
  params: GenerateAdminCodeParams
): Promise<GenerateAdminCodeResponse> {
  return requestGenerateAdminActivationCode(params)
}
