'use client'

import type { ReactNode } from 'react'
import { 
  SuperAdminSidebar, 
  SuperAdminHeader,
  ClientSuperAdminGuard 
} from '@/features/super-admin'
import { SidebarProvider } from '@/contexts/SidebarContext'
import { SidebarAwareLayout } from '@/components/SidebarAwareLayout'
import { ToastContainer } from '@/components/NotificationToast'

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  return (
    <ClientSuperAdminGuard>
      <SidebarProvider>
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900">
          <SuperAdminSidebar />
          <SidebarAwareLayout>
            <div className="bg-slate-800/50 backdrop-blur-sm border-b border-slate-700/50 px-4 sm:px-6 lg:px-8 py-4">
              <SuperAdminHeader />
            </div>
            <main className="py-8">
              <div className="px-4 sm:px-6 lg:px-8">
                {children}
              </div>
            </main>
          </SidebarAwareLayout>
          <ToastContainer />
        </div>
      </SidebarProvider>
    </ClientSuperAdminGuard>
  )
}

