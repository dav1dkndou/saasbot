import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import type { BankAccountData } from '@/features/bank-account/types'
import { fetchBankAccountStatus } from '@/features/bank-account/api/fetchBankAccountStatus'

const BANK_ACCOUNT_STATUS_QUERY_KEY = 'bank-account-status'

export function useBankAccountStatus() {
  const { user } = useAuth()

  const {
    data: result,
    error,
    isLoading,
    refetch
  } = useQuery<BankAccountData, Error>({
    queryKey: [BANK_ACCOUNT_STATUS_QUERY_KEY, user?.id],
    queryFn: fetchBankAccountStatus,
    enabled: !!user,
    refetchOnMount: false
  })

  return {
    bankAccount: result || null,
    error: error || null,
    isLoading,
    refetch
  }
}
