import { apiInstance } from '@/lib/axios'

interface UpdateResponse {
  success: boolean
  message?: string
}

type SettingValueType = 'json' | 'boolean' | 'text'

function getSettingType(value: unknown): SettingValueType {
  if (typeof value === 'boolean') {
    return 'boolean'
  }

  if (typeof value === 'object') {
    return 'json'
  }

  return 'text'
}

function assertSuccess(response: UpdateResponse, fallbackMessage: string): void {
  if (!response.success) {
    throw new Error(response.message || fallbackMessage)
  }
}

export async function updateSettings(
  key?: string,
  value?: unknown,
  settings?: Record<string, unknown>
): Promise<void> {
  if (key !== undefined && value !== undefined) {
    const response = await apiInstance.put<UpdateResponse>('/api/super-admin/settings', {
      setting_key: key,
      setting_value: value,
      setting_type: getSettingType(value),
    })

    assertSuccess(response.data, 'Failed to update setting')
    return
  }

  if (settings) {
    const response = await apiInstance.post<UpdateResponse>('/api/super-admin/settings', {
      settings,
    })

    assertSuccess(response.data, 'Failed to update settings')
    return
  }

  throw new Error('Either key/value or settings must be provided')
}
