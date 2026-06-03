import { TransactionsClient } from '@/features/super-admin'

export const dynamic = 'auto'
export const revalidate = 120

export default function SuperAdminTransactionsPage() {
  return <TransactionsClient />
}

