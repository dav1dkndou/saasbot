import { ApiResponse } from '@/types/global'
import { apiInstance } from '@/lib/axios'
import { SystemSettings } from '../types'

function extractSettingsData(
  response: ApiResponse<Partial<SystemSettings>>,
  errorMessage: string
): Partial<SystemSettings> {
  if (!response.success) {
    throw new Error(errorMessage)
  }

  return response.data ?? {}
}

export async function fetchAdminSettings(): Promise<Partial<SystemSettings>> {
  const response = await apiInstance.get<ApiResponse<Partial<SystemSettings>>>('/api/super-admin/settings')
  return extractSettingsData(response.data, 'Failed to fetch admin settings')
}
