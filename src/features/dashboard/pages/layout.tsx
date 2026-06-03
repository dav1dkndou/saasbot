'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { SidebarAwareLayout } from '@/components/SidebarAwareLayout'
import SuspendedUserCheck from '@/components/SuspendedUserCheck'
import { SidebarProvider } from '@/contexts/SidebarContext'
import { PlanInfoProvider } from '@/contexts/plan-info'
import { AuthGuard, SessionValidator } from '@/features/auth-guard'
import { useAuthHeartbeat } from '@/features/auth/hooks/useAuthHooks'
import { PerformanceMonitor } from '@/features/performance-monitor'
import { useBankAccountStatus } from '@/hooks/useBankAccountStatus'
import { DashboardHeader } from '../components/DashboardHeader'
import { DashboardSidebar } from '../components/DashboardSidebar'

interface DashboardLayoutProps {
  children: ReactNode
}

const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000
const SESSION_VALIDATION_INTERVAL_MS = 10 * 60 * 1000
const PERFORMANCE_TOGGLE_KEY = 'P'
const ONBOARDING_COMPLETE_EVENT = 'bankOnboardingComplete'

const shouldTogglePerformanceMonitor = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) && event.shiftKey && event.key === PERFORMANCE_TOGGLE_KEY

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const [showPerformanceMonitor, setShowPerformanceMonitor] = useState(false)

  const heartbeat = useAuthHeartbeat()
  const queryClient = useQueryClient()
  const { data: bankStatusData } = useBankAccountStatus()

  const isOnboarding = bankStatusData?.success === true && bankStatusData?.data?.completed === false

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      heartbeat.mutate()
    }, HEARTBEAT_INTERVAL_MS)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [heartbeat])

  useEffect(() => {
    const handleOnboardingComplete = () => {
      queryClient.invalidateQueries({ queryKey: ['bank-account-status'] })
    }

    window.addEventListener(ONBOARDING_COMPLETE_EVENT, handleOnboardingComplete)

    return () => {
      window.removeEventListener(ONBOARDING_COMPLETE_EVENT, handleOnboardingComplete)
    }
  }, [queryClient])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!shouldTogglePerformanceMonitor(event)) {
        return
      }

      event.preventDefault()
      setShowPerformanceMonitor((previous) => !previous)
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  return (
    <AuthGuard requireAuth requiredRole="user" fallbackUrl="/auth/login" showLoadingScreen={false}>
      <SessionValidator enableAutoCleanup={false} checkInterval={SESSION_VALIDATION_INTERVAL_MS}>
        <PlanInfoProvider>
          <SidebarProvider>
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900">
              <DashboardSidebar isOnboarding={isOnboarding} />
              <SuspendedUserCheck />

              <SidebarAwareLayout>
                <DashboardHeader />

                <main className="py-8 pb-20 lg:pb-8">
                  <div className="px-4 sm:px-6 lg:px-8">{children}</div>
                </main>
              </SidebarAwareLayout>

              <PerformanceMonitor
                isVisible={showPerformanceMonitor}
                onToggle={() => setShowPerformanceMonitor((previous) => !previous)}
                position="bottom-right"
              />
            </div>
          </SidebarProvider>
        </PlanInfoProvider>
      </SessionValidator>
    </AuthGuard>
  )
}
