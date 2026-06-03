'use client'

import { useCallback, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { handleApiError, superAdminKeys } from '@/features/common'
import { toast } from 'sonner'
import { fetchSettings, updateSetting, updateSettings } from '../api/fetchSettings'
import { SystemSettings } from '../types'

type SettingsMap = Partial<SystemSettings>

export function useSuperAdminSettingsQuery() {
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: superAdminKeys.settings(),
    queryFn: fetchSettings,
    staleTime: 5 * 60 * 1000,
    gcTime: Math.max(CACHE_TIME, 15 * 60 * 1000),
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  const updateSettingMutation = useMutation({
    mutationFn: updateSetting,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: superAdminKeys.settings() })
      toast.success('Setting updated successfully')
    },
    onError: error => {
      handleApiError(error, 'Failed to update setting')
    },
  })

  const updateSettingsMutation = useMutation({
    mutationFn: updateSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: superAdminKeys.settings() })
      toast.success('Settings updated successfully')
    },
    onError: error => {
      handleApiError(error, 'Failed to update settings')
    },
  })

  const settings = useMemo<SettingsMap>(() => query.data?.data ?? {}, [query.data])

  const getSetting = useCallback(
    (key: string, defaultValue: unknown = null): unknown => {
      const setting = settings[key as keyof SystemSettings]
      return setting?.value ?? defaultValue
    },
    [settings]
  )

  const doUpdateSetting = async (key: string, value: unknown): Promise<boolean> => {
    try {
      await updateSettingMutation.mutateAsync({ settingKey: key, settingValue: value })
      return true
    } catch {
      return false
    }
  }

  const doUpdateSettings = async (newSettings: Record<string, unknown>): Promise<boolean> => {
    try {
      await updateSettingsMutation.mutateAsync({ settings: newSettings })
      return true
    } catch {
      return false
    }
  }

  const refetch = async () => {
    await query.refetch()
  }

  return {
    settings,
    loading: query.isPending,
    error: query.error?.message || null,
    refetch,
    updateSetting: doUpdateSetting,
    updateSettings: doUpdateSettings,
    getSetting,
    isUpdating: updateSettingMutation.isPending || updateSettingsMutation.isPending,
  }
}
