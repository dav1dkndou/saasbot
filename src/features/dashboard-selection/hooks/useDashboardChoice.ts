'use client'

import { useState, useCallback } from 'react'
import type { DashboardChoice } from '../types'

const STORAGE_KEY = 'dashboard-preference'
const DASHBOARD_ROUTES: Record<DashboardChoice, string> = {
  user: '/dashboard',
  admin: '/super-admin'
}

const isBrowser = () => typeof window !== 'undefined'

const parseDashboardChoice = (value: string | null): DashboardChoice | null => {
  if (value === 'user' || value === 'admin') {
    return value
  }

  return null
}

const getStorage = () => {
  if (!isBrowser()) {
    return null
  }

  return window.localStorage
}

export function useDashboardChoice() {
  const [rememberChoice, setRememberChoice] = useState(false)
  const [selectedDashboard, setSelectedDashboard] = useState<DashboardChoice | null>(null)

  const getSavedChoice = useCallback((): DashboardChoice | null => {
    const storage = getStorage()
    if (!storage) {
      return null
    }

    return parseDashboardChoice(storage.getItem(STORAGE_KEY))
  }, [])

  const saveChoice = useCallback((choice: DashboardChoice) => {
    const storage = getStorage()
    if (!storage) {
      return
    }

    storage.setItem(STORAGE_KEY, choice)
  }, [])

  const clearPreference = useCallback(() => {
    const storage = getStorage()
    if (storage) {
      storage.removeItem(STORAGE_KEY)
    }

    setRememberChoice(false)
  }, [])

  const handleSelection = useCallback(
    (choice: DashboardChoice, remember: boolean) => {
      if (remember) {
        saveChoice(choice)
      }

      return DASHBOARD_ROUTES[choice]
    },
    [saveChoice]
  )

  return {
    selectedDashboard,
    setSelectedDashboard,
    rememberChoice,
    setRememberChoice,
    getSavedChoice,
    clearPreference,
    handleSelection,
  }
}
