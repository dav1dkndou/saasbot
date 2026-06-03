'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateSettings as updateSettingsApi } from '../api/updateSettings'
import { SystemSettings } from '../types'

const QUERY_KEYS = {
  ADMIN_SETTINGS: ['admin-settings'] as const,
}

type UpdatePayload = {
  key: string
  value: unknown
}

type SettingType = 'json' | 'boolean' | 'text'

function resolveSettingType(value: unknown): SettingType {
  if (typeof value === 'boolean') {
    return 'boolean'
  }

  if (typeof value === 'object') {
    return 'json'
  }

  return 'text'
}

export function useUpdateAdminSetting() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: ({ key, value }: UpdatePayload) => updateSettingsApi(key, value),
    onSuccess: (_, { key, value }) => {
      queryClient.setQueryData(QUERY_KEYS.ADMIN_SETTINGS, (oldData: Partial<SystemSettings> | undefined) => ({
        ...(oldData ?? {}),
        [key]: {
          value,
          type: resolveSettingType(value),
          description: oldData?.[key as keyof SystemSettings]?.description ?? '',
          updated_at: new Date().toISOString(),
        },
      }))
    },
    onError: error => {
      console.error(' Failed to update setting:', error)
    },
  })

  return {
    updateSetting: (key: string, value: unknown) =>
      mutation
        .mutateAsync({ key, value })
        .then(() => true)
        .catch(() => false),
    isLoading: mutation.isPending,
    error: mutation.error?.message || null,
  }
}
