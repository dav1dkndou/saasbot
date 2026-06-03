import { DashboardPage } from '@/features/dashboard'

export const dynamic = 'auto'
export const revalidate = 300

export default function Page() {
  return <DashboardPage />
}
