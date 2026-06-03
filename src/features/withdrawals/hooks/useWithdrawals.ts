'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchWithdrawalStats,
  fetchWithdrawalHistory,
  fetchBankAccounts,
  createWithdrawal,
  addBankAccount
} from '../api/withdrawalApi';
import { withdrawalKeys, bankAccountKeys, handleApiError } from '@/features/common';
import { toast } from 'sonner';
import type { WithdrawStats } from '../types';

const WITHDRAWAL_QUERY_GC_TIME = 1000 * 60 * 30;
const WITHDRAWAL_QUERY_STALE_TIME = 1000 * 60 * 2;

const EMPTY_STATS: WithdrawStats = {
  totalRevenue: 0,
  availableRevenue: 0,
  totalWithdrawn: 0,
  pendingWithdraw: 0
};

const EMPTY_HISTORY: ReturnType<typeof fetchWithdrawalHistory> extends Promise<infer T> ? T : never = [];
const EMPTY_BANK_ACCOUNTS: ReturnType<typeof fetchBankAccounts> extends Promise<infer T> ? T : never = [];

export function useWithdrawalStats() {
  const query = useQuery({
    queryKey: withdrawalKeys.stats(undefined),
    queryFn: fetchWithdrawalStats,
    staleTime: WITHDRAWAL_QUERY_STALE_TIME,
    gcTime: WITHDRAWAL_QUERY_GC_TIME,
    refetchOnMount: false,
    refetchOnWindowFocus: false
  });

  return {
    stats: query.data || EMPTY_STATS,
    loading: query.isLoading,
    error: query.error?.message || null,
    refetch: query.refetch
  };
}

export function useWithdrawalHistory() {
  const query = useQuery({
    queryKey: withdrawalKeys.history(undefined),
    queryFn: fetchWithdrawalHistory,
    staleTime: WITHDRAWAL_QUERY_STALE_TIME,
    gcTime: WITHDRAWAL_QUERY_GC_TIME,
    refetchOnMount: false,
    refetchOnWindowFocus: false
  });

  return {
    history: query.data || EMPTY_HISTORY,
    loading: query.isLoading,
    error: query.error?.message || null,
    refetch: query.refetch
  };
}

export function useBankAccounts() {
  const query = useQuery({
    queryKey: bankAccountKeys.all,
    queryFn: fetchBankAccounts,
    staleTime: WITHDRAWAL_QUERY_STALE_TIME,
    gcTime: WITHDRAWAL_QUERY_GC_TIME,
    refetchOnMount: false,
    refetchOnWindowFocus: false
  });

  return {
    accounts: query.data || EMPTY_BANK_ACCOUNTS,
    loading: query.isLoading,
    error: query.error?.message || null,
    refetch: query.refetch
  };
}

export function useCreateWithdrawal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createWithdrawal,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: withdrawalKeys.all });
      toast.success(`${data.message}! Ref: ${data.referenceNumber}`);
    },
    onError: (error) => {
      handleApiError(error, 'Gagal mengajukan withdraw');
    }
  });
}

export function useAddBankAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: addBankAccount,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: bankAccountKeys.all });
      toast.success(`${data.message}`);
    },
    onError: (error) => {
      handleApiError(error, 'Gagal menambah rekening bank');
    }
  });
}
