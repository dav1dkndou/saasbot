import { apiInstance } from '@/lib/axios'
import {
  SettingsApiResponse,
  UpdateSettingParams,
  UpdateSettingsParams,
} from '../types'

type BasicMutationResponse = {
  success: boolean
  error?: string
}

type UploadBrandingImageResponse = {
  success: boolean
  data: {
    file_path: string
  }
  error?: string
}

function assertSuccess(data: { success: boolean; error?: string }): void {
  if (!data.success && data.error) {
    throw new Error(data.error)
  }
}

function resolveSettingType(value: unknown): 'json' | 'boolean' | 'text' {
  if (typeof value === 'boolean') {
    return 'boolean'
  }

  if (typeof value === 'object') {
    return 'json'
  }

  return 'text'
}

export async function fetchSettings(): Promise<SettingsApiResponse> {
  const { data } = await apiInstance.get<SettingsApiResponse>(
    '/api/super-admin/settings',
    { withCredentials: true }
  )

  assertSuccess(data)
  return data
}

export async function updateSetting(params: UpdateSettingParams): Promise<{ success: boolean }> {
  const { data } = await apiInstance.put<BasicMutationResponse>(
    '/api/super-admin/settings',
    {
      setting_key: params.settingKey,
      setting_value: params.settingValue,
      setting_type: params.settingType ?? resolveSettingType(params.settingValue),
    },
    { withCredentials: true }
  )

  assertSuccess(data)
  return { success: data.success }
}

export async function updateSettings(params: UpdateSettingsParams): Promise<{ success: boolean }> {
  const { data } = await apiInstance.post<BasicMutationResponse>(
    '/api/super-admin/settings',
    { settings: params.settings },
    { withCredentials: true }
  )

  assertSuccess(data)
  return { success: data.success }
}

export async function uploadBrandingImage(formData: FormData): Promise<UploadBrandingImageResponse> {
  const { data } = await apiInstance.post<UploadBrandingImageResponse>(
    '/api/super-admin/settings/upload',
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      withCredentials: true,
    }
  )
  return data
}
