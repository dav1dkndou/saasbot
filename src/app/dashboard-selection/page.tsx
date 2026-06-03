import { DashboardSelector } from '@/features/dashboard-selection'

export const dynamic = 'auto'
export const revalidate = 300

export default function DashboardSelectionPage() {
  return <DashboardSelector />
}

