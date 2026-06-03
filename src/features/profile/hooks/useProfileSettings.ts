'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  cancelSubscription,
  fetchAutoRenewalSettings,
  fetchNotificationSettings,
  fetchProfileStats,
  fetchRevenueStats,
  updateProfile,
  updateAutoRenewalSettings,
  updateNotificationSettings,
} from '../api/profileApi';
import { profileKeys, handleApiError } from '@/features/common';
import type { AutoRenewalSettings, NotificationSettings, ProfileStats, RevenueStats } from '../types';
import { toast } from 'sonner';

const THIRTY_MINUTES_IN_MS = 1000 * 60 * 30;
const SUBSCRIPTION_QUERY_KEY = ['subscription'] as const;

const DEFAULT_PROFILE_STATS: ProfileStats = {
  activeBots: 0,
  totalStores: 0,
  totalProducts: 0,
  ordersThisMonth: 0,
};

const DEFAULT_REVENUE_STATS: RevenueStats = {
  totalRevenue: 0,
  availableRevenue: 0,
  totalWithdrawn: 0,
  pendingWithdraw: 0,
};

const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  email_notifications: true,
  push_notifications: true,
  marketing_emails: false,
};

const DEFAULT_AUTO_RENEWAL_SETTINGS: AutoRenewalSettings = {
  enabled: false,
  payment_method: 'qris',
};

function getErrorMessage(error: unknown): string | null {
  if (error instanceof Error) {
    return error.message;
  }

  return null;
}

function createApiErrorHandler(message: string) {
  return (error: unknown) => {
    handleApiError(error, message);
  };
}

function invalidateProfileQuery(queryClient: ReturnType<typeof useQueryClient>, queryKey: readonly unknown[]) {
  return queryClient.invalidateQueries({ queryKey });
}

export function useProfileStats() {
  const query = useQuery({
    queryKey: profileKeys.stats(),
    queryFn: fetchProfileStats,
    gcTime: THIRTY_MINUTES_IN_MS,
  });

  return {
    stats: query.data || DEFAULT_PROFILE_STATS,
    loading: query.isLoading,
    error: getErrorMessage(query.error),
    refetch: query.refetch,
  };
}

export function useRevenueStats() {
  const query = useQuery({
    queryKey: profileKeys.revenue(),
    queryFn: fetchRevenueStats,
    gcTime: THIRTY_MINUTES_IN_MS,
  });

  return {
    stats: query.data || DEFAULT_REVENUE_STATS,
    loading: query.isLoading,
    error: getErrorMessage(query.error),
    refetch: query.refetch,
  };
}

export function useNotificationSettings() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: profileKeys.notifications(),
    queryFn: fetchNotificationSettings,
  });

  const mutation = useMutation({
    mutationFn: updateNotificationSettings,
    onSuccess: () => {
      void invalidateProfileQuery(queryClient, profileKeys.notifications());
      toast.success('Notification settings updated successfully!');
    },
    onError: createApiErrorHandler('Failed to update notification settings'),
  });

  return {
    settings: query.data || DEFAULT_NOTIFICATION_SETTINGS,
    loading: query.isLoading,
    error: getErrorMessage(query.error),
    update: mutation.mutateAsync,
    isUpdating: mutation.isPending,
  };
}

export function useAutoRenewalSettings() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: profileKeys.autoRenewal(),
    queryFn: fetchAutoRenewalSettings,
  });

  const mutation = useMutation({
    mutationFn: updateAutoRenewalSettings,
    onSuccess: () => {
      void invalidateProfileQuery(queryClient, profileKeys.autoRenewal());
      toast.success('Auto-renewal settings updated successfully!');
    },
    onError: createApiErrorHandler('Failed to update auto-renewal settings'),
  });

  return {
    settings: query.data || DEFAULT_AUTO_RENEWAL_SETTINGS,
    loading: query.isLoading,
    error: getErrorMessage(query.error),
    update: mutation.mutateAsync,
    isUpdating: mutation.isPending,
  };
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateProfile,
    onSuccess: (data) => {
      void invalidateProfileQuery(queryClient, profileKeys.all);
      if (data.emailChanged) {
        toast.success('Email berhasil diubah! Silakan logout dan login kembali dengan email baru.');
      } else {
        toast.success('Profile updated successfully!');
      }
    },
    onError: createApiErrorHandler('Failed to update profile'),
  });
}

export function useCancelSubscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: cancelSubscription,
    onSuccess: () => {
      void invalidateProfileQuery(queryClient, SUBSCRIPTION_QUERY_KEY);
      toast.success('Plan berhasil dibatalkan!');
    },
    onError: createApiErrorHandler('Failed to cancel plan'),
  });
}
