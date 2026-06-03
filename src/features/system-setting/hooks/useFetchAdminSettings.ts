'use client'

import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { fetchAdminSettings } from '../api/fetchAdminSettings'
import { SystemSettings } from '../types'

function resolveSettingValue<T>(
  settings: Partial<SystemSettings> | undefined,
  key: string,
  defaultValue?: T
): T {
  const setting = settings?.[key as keyof SystemSettings]
  return (setting?.value as T | undefined) ?? (defaultValue as T)
}

const QUERY_KEYS = {
  ADMIN_SETTINGS: ['admin-settings'] as const,
}

export function useFetchAdminSettings() {
  const query = useQuery({
    queryKey: QUERY_KEYS.ADMIN_SETTINGS,
    queryFn: fetchAdminSettings,
    gcTime: CACHE_TIME,
    retry: retryConfig.retry,
    retryDelay: retryConfig.retryDelay,
  })

  const getSetting = useCallback(
    <T = unknown>(key: string, defaultValue?: T): T => resolveSettingValue(query.data, key, defaultValue),
    [query.data]
  )

  return {
    settings: query.data ?? {},
    loading: query.isPending,
    error: query.error?.message || null,
    refetch: query.refetch,
    getSetting,
  }
}
