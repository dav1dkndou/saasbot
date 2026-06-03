import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/components/NotificationToast'
import {
  changeUserSubscription,
  createPlan,
  deletePlan,
  fetchSubscriptionPlans,
  type ChangeUserSubscriptionResponse,
  type CreatePlanPayload,
  type SubscriptionPlan,
  type UpdatePlanPayload,
  updatePlan,
} from '../api/subscriptionPlans'

export const subscriptionPlansKeys = {
  all: ['subscription-plans'] as const,
  list: () => [...subscriptionPlansKeys.all, 'list'] as const,
}

export function useSubscriptionPlans(initialData?: SubscriptionPlan[]) {
  return useQuery({
    queryKey: subscriptionPlansKeys.list(),
    queryFn: fetchSubscriptionPlans,
    initialData,
  })
}

export function useUpdatePlan() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updatePlan,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: subscriptionPlansKeys.all })
      queryClient.invalidateQueries({ queryKey: ['subscription'] })
      queryClient.invalidateQueries({ queryKey: ['subscription-status'] })
      toast.success(
        'Plan Berhasil Diupdate!',
        `Plan ${data.name} telah diperbarui dengan sukses`,
        { duration: 4000 }
      )
    },
    onError: (error: Error) => {
      toast.error(
        'Gagal Update Plan',
        error.message || 'Terjadi kesalahan saat mengupdate plan',
        { duration: 6000 }
      )
    },
  })
}

export function useDeletePlan() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deletePlan,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subscriptionPlansKeys.all })
      toast.success(
        'Plan Berhasil Dihapus!',
        'Plan telah dihapus dengan sukses',
        { duration: 4000 }
      )
    },
    onError: (error: Error) => {
      toast.error(
        'Gagal Hapus Plan',
        error.message || 'Terjadi kesalahan saat menghapus plan',
        { duration: 6000 }
      )
    },
  })
}

export function useCreatePlan() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createPlan,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: subscriptionPlansKeys.all })
      toast.success(
        'Plan Berhasil Dibuat!',
        `Plan ${data.name} telah dibuat dengan sukses`,
        { duration: 4000 }
      )
    },
    onError: (error: Error) => {
      toast.error(
        'Gagal Membuat Plan',
        error.message || 'Terjadi kesalahan saat membuat plan',
        { duration: 6000 }
      )
    },
  })
}

export function useChangeUserSubscription() {
  return useMutation({
    mutationFn: changeUserSubscription,
    onSuccess: () => {
      toast.success(
        'Subscription Berhasil Diubah!',
        'Subscription user telah diperbarui',
        { duration: 4000 }
      )
    },
    onError: (error: Error) => {
      toast.error(
        'Gagal Ubah Subscription',
        error.message || 'Terjadi kesalahan saat mengubah subscription',
        { duration: 6000 }
      )
    },
  })
}

export type { SubscriptionPlan, UpdatePlanPayload, CreatePlanPayload, ChangeUserSubscriptionResponse }
