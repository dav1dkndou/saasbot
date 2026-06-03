import { useContext } from 'react'
import { BankAccountContext } from '../providers/BankAccountProvider'

const BANK_ACCOUNT_PROVIDER_ERROR = 'useBankAccount must be used within BankAccountProvider'

export function useBankAccount() {
  const context = useContext(BankAccountContext)

  if (!context) {
    throw new Error(BANK_ACCOUNT_PROVIDER_ERROR)
  }

  return context
}
