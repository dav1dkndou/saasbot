export type UserId = string
export type BankAccountId = string
export type IsoDateTimeString = string
export type NullableString = string | null

export interface ProfileContactInput {
  full_name?: string
  phone?: string
}

export interface BankAccountInput {
  bank_name: string
  account_number: string
  account_name: string
}

export interface MutationResult {
  success: boolean
  error?: string
}

export interface MutationResultWithId extends MutationResult {
  account_id?: BankAccountId
}

export interface OnboardingStatus {
  completed: boolean
  bankName: NullableString
  accountNumber: NullableString
  accountName: NullableString
  verified: boolean
}

export interface BankAccount {
  id: BankAccountId
  user_id: UserId
  bank_name: string
  account_number: string
  account_name: string
  is_primary: boolean
  is_verified: boolean
  created_at: IsoDateTimeString
  updated_at: IsoDateTimeString
}

export type CreateBankAccountParams = BankAccountInput

export interface BankAccountStatus {
  has_account: boolean
  is_verified: boolean
  accounts: BankAccount[]
}

export type OnboardingData = BankAccountInput & ProfileContactInput
