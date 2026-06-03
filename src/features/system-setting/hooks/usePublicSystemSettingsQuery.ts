'use client'

import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CACHE_TIME, retryConfig } from '@/app/config/query-client'
import { fetchPublicSettings } from '../api/fetchPublicSettings'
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
  PUBLIC_SETTINGS: ['public-settings'] as const,
}

export function usePublicSystemSettingsQuery() {
  const query = useQuery({
    queryKey: QUERY_KEYS.PUBLIC_SETTINGS,
    queryFn: fetchPublicSettings,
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
    getSetting,
  }
}
