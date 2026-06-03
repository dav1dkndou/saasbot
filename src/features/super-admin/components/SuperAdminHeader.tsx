'use client'

import { useState, useEffect } from 'react'
import { usePublicSystemSettings } from '@/contexts/SystemSettingsContext'
import { SuperAdminNotificationSystem } from './SuperAdminNotificationSystem'

const DEFAULT_SITE_NAME = 'RuncubesApps'
const DEFAULT_TIME = '--:--:--'

function getCurrentTime(): string {
  return new Date().toLocaleTimeString('id-ID')
}

export function SuperAdminHeader() {
  const { getSetting } = usePublicSystemSettings()
  const [clientTime, setClientTime] = useState<string>(DEFAULT_TIME)
  const [mounted, setMounted] = useState(false)
  const siteName = getSetting('site_name', DEFAULT_SITE_NAME)

  useEffect(() => {
    setMounted(true)

    const updateTime = () => {
      setClientTime(getCurrentTime())
    }

    updateTime()
    const interval = setInterval(updateTime, 1000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-0">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1 sm:mb-2">
          {siteName} - Super Admin
        </h1>
        <p className="text-slate-400 text-sm sm:text-base">Monitor and manage your platform performance</p>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <SuperAdminNotificationSystem />

        <div className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-500/20 text-green-400 rounded-full text-xs sm:text-sm font-medium border border-green-500/30 w-fit">
          System Online
        </div>
        <div className="text-xs sm:text-sm text-slate-400">
          Last updated: {mounted ? clientTime : DEFAULT_TIME}
        </div>
      </div>
    </div>
  )
}
