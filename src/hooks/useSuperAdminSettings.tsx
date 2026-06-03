'use client'

import { useSuperAdminSettingsQuery } from '@/features/super-admin/hooks/useSuperAdminSettingsQuery'

export type { SystemSetting, SystemSettings } from '@/features/super-admin/types'

export function useSuperAdminSettings() {
  return useSuperAdminSettingsQuery()
}
