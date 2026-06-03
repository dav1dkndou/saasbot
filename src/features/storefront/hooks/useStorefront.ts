'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelOrder,
  checkPaymentStatus,
  createOrder,
  createPayment,
  fetchPaymentMethods,
  fetchStorefront,
  fetchStorefrontOrder,
  fetchStorefrontOrders,
  getStorefrontSessionStatus,
  generateOtp,
  refreshStorefrontSession,
  storefrontLogout,
  verifyOtp
} from '../api/storefrontApi';
import type { CreateOrderParams } from '@/services/storefront/types';
import { handleApiError, storefrontKeys } from '@/features/common';
import { toast } from 'sonner';

const QUERY_CACHE_TIME = {
  short: 1000 * 60 * 10,
  medium: 1000 * 60 * 15,
  long: 1000 * 60 * 30
} as const

const SESSION_STATUS_REFETCH_INTERVAL = 1000 * 60 * 5

type StorefrontOrdersParams = {
  page?: number
  limit?: number
  status?: string
}

type CreatePaymentParams = {
  orderId: string
  paymentMethod: string
}

type OtpGenerationParams = {
  phone: string
  storeId: string
}

type OtpVerificationParams = {
  phone: string
  otp: string
  storeId: string
}

function withQueryError(error: unknown, fallbackMessage: string): void {
  handleApiError(error, fallbackMessage)
}

export function useStorefront(slug: string) {
  const query = useQuery({
    queryKey: storefrontKeys.detail(slug),
    queryFn: () => fetchStorefront(slug),
    enabled: !!slug,
    gcTime: QUERY_CACHE_TIME.long
  })

  return {
    data: query.data ?? null,
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch
  }
}

export function useStorefrontOrders(params?: StorefrontOrdersParams) {
  const query = useQuery({
    queryKey: storefrontKeys.orders(params),
    queryFn: () => fetchStorefrontOrders(params),
    gcTime: QUERY_CACHE_TIME.medium
  })

  return {
    data: query.data ?? null,
    orders: query.data?.orders ?? [],
    pagination: query.data?.pagination ?? null,
    customer: query.data?.customer ?? null,
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch
  }
}

export function useStorefrontOrder(orderId: string) {
  const query = useQuery({
    queryKey: storefrontKeys.order(orderId),
    queryFn: () => fetchStorefrontOrder(orderId),
    enabled: !!orderId,
    gcTime: QUERY_CACHE_TIME.short
  })

  return {
    order: query.data ?? null,
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch
  }
}

export function usePaymentMethods(storeId?: string) {
  const query = useQuery({
    queryKey: storefrontKeys.paymentMethods(storeId ?? 'default'),
    queryFn: () => fetchPaymentMethods(storeId),
    gcTime: QUERY_CACHE_TIME.long
  })

  return {
    methods: query.data ?? [],
    loading: query.isLoading,
    error: query.error?.message ?? null
  }
}

export function useCreateOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (params: CreateOrderParams) => createOrder(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: storefrontKeys.orders() })
      toast.success('Order berhasil dibuat!')
    },
    onError: (error) => {
      withQueryError(error, 'Gagal membuat order')
    }
  })
}

export function useCreatePayment() {
  return useMutation({
    mutationFn: ({ orderId, paymentMethod }: CreatePaymentParams) =>
      createPayment(orderId, paymentMethod),
    onError: (error) => {
      withQueryError(error, 'Gagal membuat pembayaran')
    }
  })
}

export function useCheckPaymentStatus() {
  return useMutation({
    mutationFn: (orderId: string) => checkPaymentStatus(orderId),
    onError: (error) => {
      withQueryError(error, 'Gagal memeriksa status pembayaran')
    }
  })
}

export function useCancelOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (orderId: string) => cancelOrder(orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: storefrontKeys.orders() })
      toast.success('Order berhasil dibatalkan')
    },
    onError: (error) => {
      withQueryError(error, 'Gagal membatalkan order')
    }
  })
}

export function useGenerateOtp() {
  return useMutation({
    mutationFn: ({ phone, storeId }: OtpGenerationParams) => generateOtp(phone, storeId),
    onSuccess: () => {
      toast.success('Kode OTP telah dikirim!')
    },
    onError: (error) => {
      withQueryError(error, 'Gagal mengirim OTP')
    }
  })
}

export function useVerifyOtp() {
  return useMutation({
    mutationFn: ({ phone, otp, storeId }: OtpVerificationParams) => verifyOtp(phone, storeId, otp),
    onError: (error) => {
      withQueryError(error, 'Gagal verifikasi OTP')
    }
  })
}

export function useStorefrontLogout() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: storefrontLogout,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: storefrontKeys.all })
      toast.success('Berhasil logout')
    },
    onError: (error) => {
      withQueryError(error, 'Gagal logout')
    }
  })
}

export function useRefreshStorefrontSession() {
  return useMutation({
    mutationFn: (botSlug: string) => refreshStorefrontSession(botSlug)
  })
}

export function useStorefrontSessionStatus(botSlug: string, enabled = true) {
  return useQuery({
    queryKey: ['storefront', 'session', 'status', botSlug],
    queryFn: () => getStorefrontSessionStatus(botSlug),
    enabled: enabled && !!botSlug,
    refetchInterval: SESSION_STATUS_REFETCH_INTERVAL
  })
}

