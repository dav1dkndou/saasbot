export type {
  WithdrawHistory,
  WithdrawalStatus,
  WithdrawStats,
  CreateWithdrawalResponse
} from '@/types/api';

export interface BankAccount {
  id: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  is_primary: boolean;
  verified: boolean;
}

export interface CreateWithdrawalParams {
  amount: number;
  bankAccountId: string;
}

export interface AddBankAccountParams {
  bank_name: string;
  account_number: string;
  account_name: string;
}
