'use client'

import { useSidebar } from '@/contexts/SidebarContext'
import { usePathname } from 'next/navigation'

interface SidebarAwareLayoutProps {
  children: React.ReactNode
  className?: string
}

export function SidebarAwareLayout({ children, className = '' }: SidebarAwareLayoutProps) {
  const { isDashboardCollapsed, isSuperAdminCollapsed } = useSidebar()
  const pathname = usePathname()

  const isInDashboard = pathname.startsWith('/dashboard') && !pathname.startsWith('/dashboard-selection')
  const isInSuperAdmin = pathname.startsWith('/super-admin')

  const marginClass = isInDashboard
    ? (isDashboardCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded')
    : isInSuperAdmin
      ? (isSuperAdminCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded')
      : ''

  return (
    <div className={`sidebar-transition ${marginClass} ${className}`}>
      {children}
    </div>
  )
}
