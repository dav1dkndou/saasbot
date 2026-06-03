import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiInstance } from '@/lib/axios';
import { bankAccountKeys, handleApiError } from '@/features/common';
import { fetchBankAccountStatus } from '../api/fetchBankAccountStatus';
import type { MutationResult, OnboardingBankParams } from '../types';

const BANK_ACCOUNT_GC_TIME_MS = 1000 * 60 * 30;
const BANK_ACCOUNT_STALE_TIME_MS = 1000 * 60 * 5;
const BANK_ACCOUNT_UPDATE_ENDPOINT = '/api/bank-account/update';
const BANK_ACCOUNT_ONBOARDING_ENDPOINT = '/api/bank-account/onboarding';
const PROFILE_UPDATE_NAME_ENDPOINT = '/api/profile/update-name';

const assertMutationSuccess = (result: MutationResult): MutationResult => {
    if (!result.success && result.error) {
        throw new Error(result.error);
    }

    return result;
};

const mutateBankAccount = async (
    endpoint: string,
    payload: OnboardingBankParams | { newFullName: string },
): Promise<MutationResult> => {
    const response = await apiInstance.post<MutationResult>(endpoint, payload);
    return assertMutationSuccess(response.data);
};

const updateBankAccount = async (params: OnboardingBankParams): Promise<MutationResult> => {
    return mutateBankAccount(BANK_ACCOUNT_UPDATE_ENDPOINT, params);
};

const onboardingBankAccount = async (params: OnboardingBankParams): Promise<MutationResult> => {
    return mutateBankAccount(BANK_ACCOUNT_ONBOARDING_ENDPOINT, params);
};

const updateProfileName = async (newFullName: string): Promise<MutationResult> => {
    return mutateBankAccount(PROFILE_UPDATE_NAME_ENDPOINT, { newFullName });
};

const toErrorMessage = (error: unknown): string | null => {
    if (error instanceof Error) {
        return error.message;
    }

    return null;
};

export function useBankAccountStatus() {
    const query = useQuery({
        queryKey: bankAccountKeys.status(undefined),
        queryFn: fetchBankAccountStatus,
        staleTime: BANK_ACCOUNT_STALE_TIME_MS,
        gcTime: BANK_ACCOUNT_GC_TIME_MS,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
    });

    return {
        data: query.data || null,
        loading: query.isLoading,
        error: toErrorMessage(query.error),
        refetch: query.refetch,
    };
}

export function useUpdateBankAccount() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: updateBankAccount,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: bankAccountKeys.all });
            toast.success('Data rekening bank berhasil diupdate');
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal mengupdate data rekening');
        },
    });
}

export function useOnboardingBankAccount() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: onboardingBankAccount,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: bankAccountKeys.all });
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal menyimpan data rekening');
        },
    });
}

export function useUpdateProfileName() {
    return useMutation({
        mutationFn: updateProfileName,
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal memperbarui nama profil');
        },
    });
}
