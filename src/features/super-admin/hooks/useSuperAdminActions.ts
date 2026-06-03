'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { handleApiError, superAdminKeys } from '@/features/common'
import { toast } from 'sonner'
import {
    changePlan,
    deleteUser,
    extendTrial,
    fetchUserDetail,
    forceCompletePayment,
    resetUserPassword,
    suspendUser,
    updateBrandingSettings,
    updateUser,
} from '../api/userActions'

type SuspendAction = 'suspend' | 'unsuspend'

type UpdateUserPayload = {
    userId: string
    authUserId: string
    updates: {
        fullName?: string
        email?: string
        password?: string
    }
}

type ChangePlanPayload = {
    userId: string
    planSlug: string
}

type ExtendTrialPayload = {
    userId: string
    days: number
}

type ForceCompletePaymentPayload = {
    paymentId: string
    notes?: string
}

type BrandingSettingsPayload = {
    site_name?: string
    site_description?: string
    logo_url?: string
    favicon_url?: string
    primary_color?: string
}

function onMutationError(error: unknown, fallbackMessage: string): void {
    handleApiError(error, fallbackMessage)
}

function onMutationSuccess(message: string): void {
    toast.success(message)
}

export function useUserDetail(userId: string, enabled = true) {
    return useQuery({
        queryKey: superAdminKeys.userDetail(userId),
        queryFn: () => fetchUserDetail(userId),
        enabled: enabled && Boolean(userId),
    })
}

export function useSuspendUser() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ userId, action }: { userId: string; action: SuspendAction }) =>
            suspendUser(userId, action),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.all })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal suspend/unsuspend user'),
    })
}

export function useDeleteUser() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (userId: string) => deleteUser(userId),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.all })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal menghapus user'),
    })
}

export function useUpdateUser() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ userId, authUserId, updates }: UpdateUserPayload) =>
            updateUser(userId, authUserId, updates),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.all })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal update user'),
    })
}

export function useChangePlan() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ userId, planSlug }: ChangePlanPayload) => changePlan(userId, planSlug),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.all })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal ubah plan'),
    })
}

export function useExtendTrial() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ userId, days }: ExtendTrialPayload) => extendTrial(userId, days),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.all })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal extend trial'),
    })
}

export function useResetUserPassword() {
    return useMutation({
        mutationFn: (userId: string) => resetUserPassword(userId),
        onSuccess: onMutationSuccess,
        onError: error => onMutationError(error, 'Gagal reset password'),
    })
}

export function useForceCompletePayment() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ paymentId, notes }: ForceCompletePaymentPayload) =>
            forceCompletePayment(paymentId, notes),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.all })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal force complete payment'),
    })
}

export function useUpdateBrandingSettings() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (settings: BrandingSettingsPayload) => updateBrandingSettings(settings),
        onSuccess: message => {
            queryClient.invalidateQueries({ queryKey: superAdminKeys.settings() })
            onMutationSuccess(message)
        },
        onError: error => onMutationError(error, 'Gagal update branding settings'),
    })
}
