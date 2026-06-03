import { createContext, useMemo, type ReactNode } from 'react'
import { useBankAccountStatus } from '../hooks/useBankAccountStatus'
import type { BankAccountContextType } from '@/features/bank-account/types'

export const BankAccountContext = createContext<BankAccountContextType | undefined>(undefined)

interface BankAccountProviderProps {
    children: ReactNode
}

export function BankAccountProvider({ children }: BankAccountProviderProps) {
    const { bankAccount, isLoading: loading, error, refetch } = useBankAccountStatus()

    const value = useMemo<BankAccountContextType>(
        () => ({
            bankAccount,
            loading,
            error,
            refetch
        }),
        [bankAccount, loading, error, refetch]
    )

    return <BankAccountContext.Provider value={value}>{children}</BankAccountContext.Provider>
}
