'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateSettings as updateSettingsApi } from '../api/updateSettings'

const QUERY_KEYS = {
  ADMIN_SETTINGS: ['admin-settings'] as const,
}

export function useUpdateAdminSettings() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: (newSettings: Record<string, unknown>) => updateSettingsApi(undefined, undefined, newSettings),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ADMIN_SETTINGS })
    },
    onError: error => {
      console.error(' Failed to update settings:', error)
    },
  })

  return {
    updateSettings: (settings: Record<string, unknown>) =>
      mutation
        .mutateAsync(settings)
        .then(() => true)
        .catch(() => false),
    isLoading: mutation.isPending,
    error: mutation.error?.message || null,
  }
}
