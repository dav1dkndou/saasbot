'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import {
  type SystemSettingsContextType,
  type SystemSettingsProviderProps,
  usePublicSystemSettings
} from '@/features/system-setting'

const SystemSettingsContext = createContext<SystemSettingsContextType | undefined>(undefined)

const SYSTEM_SETTINGS_PROVIDER_ERROR = 'useSystemSettingsContext must be used within a SystemSettingsProvider'

interface SystemSettingsProviderContentProps {
  children: ReactNode
}

export function SystemSettingsProviderContent({ children }: SystemSettingsProviderContentProps) {
  const { settings, loading, error, getSetting } = usePublicSystemSettings()

  const value = useMemo<SystemSettingsContextType>(
    () => ({
      settings: settings || {},
      loading,
      error,
      getSetting
    }),
    [settings, loading, error, getSetting]
  )

  return <SystemSettingsContext.Provider value={value}>{children}</SystemSettingsContext.Provider>
}

export function SystemSettingsProvider({ children }: SystemSettingsProviderProps) {
  return <SystemSettingsProviderContent>{children}</SystemSettingsProviderContent>
}

export function useSystemSettingsContext(): SystemSettingsContextType {
  const context = useContext(SystemSettingsContext)

  if (context === undefined) {
    throw new Error(SYSTEM_SETTINGS_PROVIDER_ERROR)
  }

  return context
}

export function usePublicSystemSettingsContext(): Pick<SystemSettingsContextType, 'settings' | 'loading' | 'error' | 'getSetting'> {
  return useSystemSettingsContext()
}

export { usePublicSystemSettings }
