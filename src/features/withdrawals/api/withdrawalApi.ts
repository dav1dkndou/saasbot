import { apiInstance } from '@/lib/axios';
import type {
  WithdrawStats,
  WithdrawHistory,
  BankAccount,
  CreateWithdrawalParams,
  AddBankAccountParams
} from '../types';

type ApiEnvelope<TData> = {
  success: boolean;
  data: TData;
  meta?: { timestamp: string };
};

type MutationEnvelope = {
  success: boolean;
  message?: string;
  error?: string;
};

type CreateWithdrawalEnvelope = MutationEnvelope & {
  referenceNumber?: string;
};

const DEFAULT_WITHDRAWAL_STATS: WithdrawStats = {
  totalRevenue: 0,
  availableRevenue: 0,
  totalWithdrawn: 0,
  pendingWithdraw: 0
};

function normalizeStats(stats?: WithdrawStats | null): WithdrawStats {
  return {
    totalRevenue: stats?.totalRevenue || 0,
    availableRevenue: stats?.availableRevenue || 0,
    totalWithdrawn: stats?.totalWithdrawn || 0,
    pendingWithdraw: stats?.pendingWithdraw || 0
  };
}

function assertMutationSuccess(payload: MutationEnvelope): void {
  if (!payload.success && payload.error) {
    throw new Error(payload.error);
  }
}

export async function fetchWithdrawalStats(): Promise<WithdrawStats> {
  const { data } = await apiInstance.get<ApiEnvelope<WithdrawStats>>('/api/withdrawals?action=stats');
  return normalizeStats(data.data || DEFAULT_WITHDRAWAL_STATS);
}

export async function fetchWithdrawalHistory(): Promise<WithdrawHistory[]> {
  const { data } = await apiInstance.get<ApiEnvelope<{ withdrawals: WithdrawHistory[] }>>('/api/withdrawals?action=history');
  return data.data?.withdrawals || [];
}

export async function fetchBankAccounts(): Promise<BankAccount[]> {
  const response = await apiInstance.get<{ accounts: BankAccount[] }>('/api/bank-accounts');
  return response.data.accounts || [];
}

export async function createWithdrawal(
  params: CreateWithdrawalParams
): Promise<{ success: boolean; message: string; referenceNumber: string }> {
  const { data } = await apiInstance.post<CreateWithdrawalEnvelope>('/api/withdrawals', params);
  assertMutationSuccess(data);

  return {
    success: true,
    message: data.message || 'Withdrawal submitted',
    referenceNumber: data.referenceNumber || ''
  };
}

export async function addBankAccount(
  params: AddBankAccountParams
): Promise<{ success: boolean; message: string }> {
  const { data } = await apiInstance.post<MutationEnvelope>('/api/bank-accounts', params);
  assertMutationSuccess(data);

  return {
    success: true,
    message: data.message || 'Bank account added'
  };
}
