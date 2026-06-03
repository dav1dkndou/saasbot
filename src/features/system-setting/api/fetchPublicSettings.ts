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

export async function fetchPublicSettings(): Promise<Partial<SystemSettings>> {
  const response = await apiInstance.get<ApiResponse<Partial<SystemSettings>>>('/api/system-settings')
  return extractSettingsData(response.data, 'Failed to fetch public settings')
}
