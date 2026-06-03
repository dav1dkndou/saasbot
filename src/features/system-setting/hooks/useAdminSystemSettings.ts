'use client'

import { UseSystemSettingsReturn } from '../types'
import { useFetchAdminSettings } from './useFetchAdminSettings'
import { useUpdateAdminSetting } from './useUpdateAdminSetting'
import { useUpdateAdminSettings } from './useUpdateAdminSettings'

export function useAdminSystemSettings(): UseSystemSettingsReturn {
  const { settings, loading, error, refetch, getSetting } = useFetchAdminSettings()
  const { updateSetting } = useUpdateAdminSetting()
  const { updateSettings } = useUpdateAdminSettings()

  return {
    settings,
    loading,
    error,
    refetch,
    updateSetting,
    updateSettings,
    getSetting,
  }
}
