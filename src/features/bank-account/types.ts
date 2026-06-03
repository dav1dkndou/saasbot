import type { QueryObserverResult } from '@tanstack/react-query';

export type BankVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface BankAccountIdentity {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface BankAccountStatus {
  has_account: boolean;
  bank_name?: string;
  account_number?: string;
  account_holder?: string;
  is_verified?: boolean;
  verification_status?: BankVerificationStatus;
  created_at?: string;
}

export interface FetchBankAccountParams {
  forceRefresh?: boolean;
}

export interface BankAccountData {
  completed: boolean;
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
  verified: boolean;
}

export interface BankAccountStatusResponse {
  success: boolean;
  data?: BankAccountData;
  error?: string;
}

export interface MutationResult {
  success: boolean;
  error?: string;
}

export interface BankAccountContextType {
  bankAccount: BankAccountData | null;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<QueryObserverResult<BankAccountData, Error>>;
}

export type OnboardingBankParams = BankAccountIdentity;

export interface UpdateProfileNameParams {
  newFullName: string;
}

