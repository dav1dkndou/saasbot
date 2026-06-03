'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { handleApiError } from '@/features/common';
import {
    checkTrialExpiry,
    deleteStoreImage,
    removeBotWebhook,
    setupBotWebhook,
    startBotPolling,
    uploadStoreImage,
} from '../api/botsApi';
import { botsQueryKeys, type Bot, type CheckTrialExpiryParams, type UploadStoreImageParams } from '../types';

type BotStatus = Bot['status'];
type ActivationStatus = 'active' | 'inactive';
type StoreImageType = 'logo' | 'banner';

type DeleteStoreImageParams = {
    storeId: string;
    imageType: StoreImageType;
};

type ToggleBotStatusResult = {
    newStatus: ActivationStatus;
    webhookManaged: boolean;
};

const invalidateBotsQueries = (queryClient: ReturnType<typeof useQueryClient>): Promise<void> => {
    return queryClient.invalidateQueries({ queryKey: botsQueryKeys.all });
};

const toImageTypeLabel = (imageType: StoreImageType): string => {
    return imageType === 'logo' ? 'Logo' : 'Banner';
};

const notifyBotActivated = (webhookConfigured: boolean): void => {
    if (webhookConfigured) {
        toast.success('Bot Diaktifkan', {
            description: 'Bot berhasil diaktifkan dan webhook telah disetup.',
            duration: 3000,
        });
        return;
    }

    toast.success('Bot Diaktifkan', {
        description: 'Bot berhasil diaktifkan.',
        duration: 3000,
    });
};

const notifyBotActivatedWithWebhookWarning = (): void => {
    toast.warning('Bot Diaktifkan', {
        description: 'Bot aktif, namun webhook setup gagal. Silakan setup manual.',
        duration: 4000,
    });
};

const notifyBotDeactivated = (webhookRemoved: boolean): void => {
    if (webhookRemoved) {
        toast.info('Bot Dinonaktifkan', {
            description: 'Bot dan webhook telah dinonaktifkan untuk keamanan.',
            duration: 3000,
        });
        return;
    }

    toast.warning('Bot Dinonaktifkan', {
        description: 'Bot dinonaktifkan, namun webhook removal gagal.',
        duration: 4000,
    });
};

export function useSetupBotWebhook() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (token: string) => setupBotWebhook(token),
        onSuccess: async () => {
            await invalidateBotsQueries(queryClient);
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal setup webhook bot');
        },
    });
}

export function useRemoveBotWebhook() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (token: string) => removeBotWebhook(token),
        onSuccess: async () => {
            await invalidateBotsQueries(queryClient);
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal menghapus webhook bot');
        },
    });
}

export function useStartBotPolling() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (token: string) => startBotPolling(token),
        onSuccess: async () => {
            await invalidateBotsQueries(queryClient);
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal memulai polling mode');
        },
    });
}

export function useCheckTrialExpiry() {
    return useMutation({
        mutationFn: (params: CheckTrialExpiryParams) => checkTrialExpiry(params),
    });
}

export function useUploadStoreImage() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (params: UploadStoreImageParams) => uploadStoreImage(params),
        onSuccess: async (_, variables) => {
            await invalidateBotsQueries(queryClient);
            toast.success(`${toImageTypeLabel(variables.imageType)} berhasil diupload!`);
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal upload gambar');
        },
    });
}

export function useDeleteStoreImage() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ storeId, imageType }: DeleteStoreImageParams) => deleteStoreImage(storeId, imageType),
        onSuccess: async (_, variables) => {
            await invalidateBotsQueries(queryClient);
            toast.success(`${toImageTypeLabel(variables.imageType)} berhasil dihapus!`);
        },
        onError: (error: unknown) => {
            handleApiError(error, 'Gagal hapus gambar');
        },
    });
}

export function useToggleBotStatus() {
    const setupWebhook = useSetupBotWebhook();
    const removeWebhook = useRemoveBotWebhook();

    const toggleStatus = async (
        currentStatus: BotStatus,
        token: string,
        hasWebhook: boolean,
    ): Promise<ToggleBotStatusResult> => {
        const newStatus: ActivationStatus = currentStatus === 'active' ? 'inactive' : 'active';
        let webhookManaged = false;

        if (newStatus === 'active') {
            if (!hasWebhook) {
                try {
                    await setupWebhook.mutateAsync(token);
                    webhookManaged = true;
                    notifyBotActivated(true);
                } catch {
                    notifyBotActivatedWithWebhookWarning();
                }
            } else {
                notifyBotActivated(false);
            }
        }

        if (newStatus === 'inactive') {
            try {
                await removeWebhook.mutateAsync(token);
                webhookManaged = true;
            } catch {
                webhookManaged = false;
            }
            notifyBotDeactivated(webhookManaged);
        }

        return { newStatus, webhookManaged };
    };

    return {
        toggleStatus,
        isLoading: setupWebhook.isPending || removeWebhook.isPending,
    };
}
