/**
 * Bank Account Service
 * Handles all bank account-related business logic
 */

import { createServiceRoleSupabase } from '@/lib/supabase'
import type {
  BankAccount,
  BankAccountId,
  BankAccountInput,
  BankAccountStatus,
  CreateBankAccountParams,
  MutationResult,
  MutationResultWithId,
  OnboardingData,
  OnboardingStatus,
  UserId,
} from './types'

const ADD_BANK_ACCOUNT_ERROR = 'Failed to add bank account'
const SET_PRIMARY_ACCOUNT_ERROR = 'Failed to set primary account'
const REMOVE_ACCOUNT_ERROR = 'Failed to remove account'
const SAVE_ACCOUNT_ERROR = 'Failed to save bank account'
const UPDATE_ACCOUNT_ERROR = 'Failed to update bank account'

type RpcMutationRow = {
  success?: boolean
  error_message?: string
  account_id?: string
}

export class BankAccountService {
  private supabase = createServiceRoleSupabase()

  private nowIso(): string {
    return new Date().toISOString()
  }

  private normalizeBankAccountInput(params: BankAccountInput): BankAccountInput {
    return {
      bank_name: params.bank_name.trim(),
      account_number: params.account_number.trim(),
      account_name: params.account_name.trim(),
    }
  }

  private extractRpcMutationRow(data: unknown): RpcMutationRow | null {
    if (!Array.isArray(data)) {
      return null
    }

    return (data[0] as RpcMutationRow | undefined) || null
  }

  private mapRpcMutationResult(
    data: unknown,
    error: { message?: string } | null,
    fallbackError: string
  ): MutationResultWithId {
    const row = this.extractRpcMutationRow(data)

    if (error || !row?.success) {
      const errorMessage = row?.error_message || error?.message || fallbackError
      return { success: false, error: errorMessage }
    }

    return {
      success: true,
      ...(row.account_id && { account_id: row.account_id }),
    }
  }

  private async ensureAccountOwnership(userId: UserId, accountId: BankAccountId): Promise<boolean> {
    const { data: account, error: fetchError } = await this.supabase
      .from('bank_accounts')
      .select('id')
      .eq('id', accountId)
      .eq('user_id', userId)
      .single()

    return !fetchError && !!account
  }

  async getBankAccounts(userId: UserId): Promise<BankAccount[]> {
    const { data: accounts, error } = await this.supabase.rpc('get_user_bank_accounts', {
      p_user_id: userId,
    })

    if (error) {
      throw new Error(`Failed to fetch bank accounts: ${error.message}`)
    }

    return accounts || []
  }

  async addBankAccount(
    userId: UserId,
    params: CreateBankAccountParams
  ): Promise<MutationResultWithId> {
    const normalized = this.normalizeBankAccountInput(params)

    const { data: result, error } = await this.supabase.rpc('add_bank_account', {
      p_user_id: userId,
      p_bank_name: normalized.bank_name,
      p_account_number: normalized.account_number,
      p_account_name: normalized.account_name,
    })

    return this.mapRpcMutationResult(result, error, ADD_BANK_ACCOUNT_ERROR)
  }

  async setPrimaryAccount(
    userId: UserId,
    accountId: BankAccountId
  ): Promise<MutationResult> {
    const { data: result, error } = await this.supabase.rpc('set_primary_bank_account', {
      p_user_id: userId,
      p_account_id: accountId,
    })

    const rpcResult = this.mapRpcMutationResult(result, error, SET_PRIMARY_ACCOUNT_ERROR)
    return rpcResult.success ? { success: true } : rpcResult
  }

  async removeAccount(
    userId: UserId,
    accountId: BankAccountId
  ): Promise<MutationResult> {
    const { data: result, error } = await this.supabase.rpc('remove_bank_account', {
      p_user_id: userId,
      p_account_id: accountId,
    })

    const rpcResult = this.mapRpcMutationResult(result, error, REMOVE_ACCOUNT_ERROR)
    return rpcResult.success ? { success: true } : rpcResult
  }

  async getAccountStatus(userId: UserId): Promise<BankAccountStatus> {
    const accounts = await this.getBankAccounts(userId)

    return {
      has_account: accounts.length > 0,
      is_verified: accounts.some(acc => acc.is_verified),
      accounts,
    }
  }

  async updateAccount(
    userId: UserId,
    accountId: BankAccountId,
    updates: Partial<CreateBankAccountParams>
  ): Promise<MutationResult> {
    const isOwner = await this.ensureAccountOwnership(userId, accountId)
    if (!isOwner) {
      return { success: false, error: 'Account not found or unauthorized' }
    }

    const updateData: Record<string, unknown> = {
      updated_at: this.nowIso(),
    }

    if (updates.bank_name) updateData.bank_name = updates.bank_name.trim()
    if (updates.account_number) updateData.account_number = updates.account_number.trim()
    if (updates.account_name) updateData.account_name = updates.account_name.trim()

    const { error: updateError } = await this.supabase
      .from('bank_accounts')
      .update(updateData)
      .eq('id', accountId)

    if (updateError) {
      return { success: false, error: updateError.message }
    }

    return { success: true }
  }

  async processOnboarding(
    userId: UserId,
    data: OnboardingData
  ): Promise<MutationResultWithId> {
    const result = await this.addBankAccount(userId, {
      bank_name: data.bank_name,
      account_number: data.account_number,
      account_name: data.account_name,
    })

    if (!result.success) {
      return result
    }

    if (data.full_name || data.phone) {
      const profileUpdates: Record<string, unknown> = {
        updated_at: this.nowIso(),
        onboarding_completed: true,
      }

      if (data.full_name) profileUpdates.full_name = data.full_name
      if (data.phone) profileUpdates.phone = data.phone

      await this.supabase.from('profiles').update(profileUpdates).eq('id', userId)
    }

    return result
  }

  async getPrimaryAccount(userId: UserId): Promise<BankAccount | null> {
    const { data: account, error } = await this.supabase
      .from('bank_accounts')
      .select('*')
      .eq('user_id', userId)
      .eq('is_primary', true)
      .single()

    if (error) {
      return null
    }

    return account
  }

  async checkOnboardingStatus(userId: UserId): Promise<OnboardingStatus> {
    const { data, error } = await this.supabase.rpc('check_bank_onboarding_status', {
      p_user_id: userId,
    })

    if (error) {
      throw new Error(`Failed to check onboarding status: ${error.message}`)
    }

    const result = data?.[0]

    return {
      completed: result?.completed || false,
      bankName: result?.bank_name || null,
      accountNumber: result?.account_number || null,
      accountName: result?.account_name || null,
      verified: result?.verified || false,
    }
  }

  async saveOnboarding(
    userId: UserId,
    params: CreateBankAccountParams
  ): Promise<MutationResult> {
    const normalized = this.normalizeBankAccountInput(params)

    const { data, error } = await this.supabase.rpc('save_bank_account_onboarding', {
      p_user_id: userId,
      p_bank_name: normalized.bank_name,
      p_account_number: normalized.account_number,
      p_account_name: normalized.account_name,
    })

    const rpcResult = this.mapRpcMutationResult(data, error, SAVE_ACCOUNT_ERROR)
    return rpcResult.success ? { success: true } : rpcResult
  }

  async updateBankAccount(
    userId: UserId,
    params: CreateBankAccountParams
  ): Promise<MutationResult> {
    const normalized = this.normalizeBankAccountInput(params)

    const { data, error } = await this.supabase.rpc('update_bank_account_data', {
      p_user_id: userId,
      p_bank_name: normalized.bank_name,
      p_account_number: normalized.account_number,
      p_account_name: normalized.account_name,
    })

    const rpcResult = this.mapRpcMutationResult(data, error, UPDATE_ACCOUNT_ERROR)
    return rpcResult.success ? { success: true } : rpcResult
  }
}

export const bankAccountService = new BankAccountService()
