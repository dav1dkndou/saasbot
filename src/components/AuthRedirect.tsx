'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getSessionCached } from '@/lib/session-cache'
import { verifySuperAdmin } from '@/features/auth/api/authApi'
import { APP_BASE_PATH } from '@/lib/url-utils'

interface AuthRedirectProps {
  children: React.ReactNode
  redirectPath?: string
}

export function AuthRedirect({ children, redirectPath }: AuthRedirectProps) {
  const [isLoading, setIsLoading] = useState(true)
  const [shouldRender, setShouldRender] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const normalizePathname = (pathname: string): string => {
      if (APP_BASE_PATH && pathname.startsWith(APP_BASE_PATH)) {
        const withoutBasePath = pathname.slice(APP_BASE_PATH.length)
        return withoutBasePath || '/'
      }

      return pathname
    }

    const checkAuthAndRedirect = async () => {
      try {
        // Check regular user session
        const { session } = await getSessionCached()

        const hasSuperAdminCookie = typeof document !== 'undefined' && document.cookie.includes('super-admin-session=')
        const isSuperAdmin = hasSuperAdminCookie ? (await verifySuperAdmin()).authorized : false

        // If on login page, handle redirects based on auth status
        if (normalizePathname(window.location.pathname) === '/auth/login') {
          if (isSuperAdmin && session) {
            // Default to regular dashboard to avoid forcing dashboard chooser
            router.replace('/dashboard')
            return
          } else if (session) {
            // Only regular user - redirect to dashboard
            router.replace('/dashboard')
            return
          }
          // No auth - stay on login page
          setShouldRender(true)
        } else if (redirectPath && (session || isSuperAdmin)) {
          // If there's a redirect path and user is authenticated
          router.replace(redirectPath)
          return
        } else {
          // Default behavior - render children
          setShouldRender(true)
        }
      } catch (error) {
        console.error('Auth check error:', error)
        setShouldRender(true)
      } finally {
        setIsLoading(false)
      }
    }

    checkAuthAndRedirect()
  }, [router, redirectPath])

  if (isLoading) {
    // Background authentication check - no loading screen
    return <>{children}</>
  }

  return shouldRender ? <>{children}</> : null
}

// Dashboard Selection Component
export function DashboardSelection() {
  const router = useRouter()

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 flex items-center justify-center p-4">
      <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8 max-w-md w-full">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-white mb-2">Choose Dashboard</h1>
          <p className="text-slate-400">You have access to multiple dashboards</p>
        </div>

        <div className="space-y-4">
          <button
            onClick={() => router.push('/dashboard')}
            className="w-full p-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors text-left"
          >
            <div className="font-semibold">User Dashboard</div>
            <div className="text-sm text-blue-200">Manage your bots and products</div>
          </button>

          <button
            onClick={() => router.push('/super-admin')}
            className="w-full p-4 bg-purple-600 hover:bg-purple-700 text-white rounded-xl transition-colors text-left"
          >
            <div className="font-semibold">Super Admin Dashboard</div>
            <div className="text-sm text-purple-200">System administration and settings</div>
          </button>
        </div>
      </div>
    </div>
  )
}
