'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

interface SidebarContextType {
  isDashboardCollapsed: boolean
  isSuperAdminCollapsed: boolean
  toggleDashboardSidebar: () => void
  toggleSuperAdminSidebar: () => void
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined)

const DASHBOARD_SIDEBAR_STORAGE_KEY = 'dashboard-sidebar-collapsed'
const SUPER_ADMIN_SIDEBAR_STORAGE_KEY = 'super-admin-sidebar-collapsed'
const SIDEBAR_PROVIDER_ERROR = 'useSidebar must be used within a SidebarProvider'

const parseStoredBoolean = (value: string | null): boolean | null => {
  if (value === null) {
    return null
  }

  try {
    const parsedValue = JSON.parse(value)
    return typeof parsedValue === 'boolean' ? parsedValue : null
  } catch {
    return null
  }
}

const readStoredState = (key: string): boolean | null => {
  if (typeof window === 'undefined') {
    return null
  }

  return parseStoredBoolean(localStorage.getItem(key))
}

const persistState = (key: string, value: boolean) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(key, JSON.stringify(value))
  }
}

interface SidebarProviderProps {
  children: ReactNode
}

export function SidebarProvider({ children }: SidebarProviderProps) {
  const [isDashboardCollapsed, setIsDashboardCollapsed] = useState(false)
  const [isSuperAdminCollapsed, setIsSuperAdminCollapsed] = useState(false)

  useEffect(() => {
    const dashboardState = readStoredState(DASHBOARD_SIDEBAR_STORAGE_KEY)
    const superAdminState = readStoredState(SUPER_ADMIN_SIDEBAR_STORAGE_KEY)

    if (dashboardState !== null) {
      setIsDashboardCollapsed(dashboardState)
    }

    if (superAdminState !== null) {
      setIsSuperAdminCollapsed(superAdminState)
    }
  }, [])

  const toggleDashboardSidebar = () => {
    setIsDashboardCollapsed((previousState) => {
      const nextState = !previousState
      persistState(DASHBOARD_SIDEBAR_STORAGE_KEY, nextState)
      return nextState
    })
  }

  const toggleSuperAdminSidebar = () => {
    setIsSuperAdminCollapsed((previousState) => {
      const nextState = !previousState
      persistState(SUPER_ADMIN_SIDEBAR_STORAGE_KEY, nextState)
      return nextState
    })
  }

  const value = useMemo<SidebarContextType>(
    () => ({
      isDashboardCollapsed,
      isSuperAdminCollapsed,
      toggleDashboardSidebar,
      toggleSuperAdminSidebar
    }),
    [isDashboardCollapsed, isSuperAdminCollapsed]
  )

  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>
}

export function useSidebar() {
  const context = useContext(SidebarContext)

  if (context === undefined) {
    throw new Error(SIDEBAR_PROVIDER_ERROR)
  }

  return context
}
