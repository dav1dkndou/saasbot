import { DashboardLayout } from '@/features/dashboard'
import type { ReactNode } from 'react'

export const dynamic = 'auto'
export const revalidate = 300

export default function Layout({
  children,
}: {
  children: ReactNode
}) {
  return <DashboardLayout>{children}</DashboardLayout>
}
