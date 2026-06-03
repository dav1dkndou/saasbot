'use client'

import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/auth'
import { apiInstance } from '@/lib/axios'

type BankAccountStatusData = { success: boolean; data?: { completed: boolean } }

const BANK_ACCOUNT_STATUS_STALE_TIME = 5 * 60 * 1000

async function fetchBankAccountStatus(): Promise<BankAccountStatusData> {
  const { data } = await apiInstance.get<BankAccountStatusData>('/api/bank-account/status')
  return data
}

export function useBankAccountStatus() {
  const { user } = useAuth()
  const userId = user?.id

  return useQuery<BankAccountStatusData>({
    queryKey: ['bank-account-status', userId],
    queryFn: fetchBankAccountStatus,
    enabled: !!userId,
    staleTime: BANK_ACCOUNT_STATUS_STALE_TIME,
    refetchOnWindowFocus: true,
    refetchOnMount: true
  })
}
