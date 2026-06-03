import { apiInstance } from '@/lib/axios';
import type {
    CheckTrialExpiryParams,
    CheckTrialExpiryResponse,
    TelegramBotAction,
    TelegramBotResponse,
    UploadStoreImageParams,
    UploadStoreImageResponse,
} from '../types';

const TELEGRAM_BOT_ENDPOINT = '/api/telegram/bot';
const TRIAL_EXPIRY_ENDPOINT = '/api/subscription/check-trial-expiry';
const STORE_IMAGE_ENDPOINT = '/api/stores/upload-image';

const ensureApiSuccess = <T extends { success: boolean; error?: string }>(response: T): void => {
    if (!response.success && response.error) {
        throw new Error(response.error);
    }
};

const createStoreImageDeleteUrl = (storeId: string, imageType: 'logo' | 'banner'): string => {
    const params = new URLSearchParams({ storeId, imageType });
    return `${STORE_IMAGE_ENDPOINT}?${params.toString()}`;
};

export async function telegramBotAction(params: TelegramBotAction): Promise<TelegramBotResponse> {
    const { data } = await apiInstance.post<TelegramBotResponse>(TELEGRAM_BOT_ENDPOINT, params);
    ensureApiSuccess(data);
    return data;
}

export async function setupBotWebhook(token: string): Promise<TelegramBotResponse> {
    return telegramBotAction({ action: 'setup_webhook', token });
}

export async function removeBotWebhook(token: string): Promise<TelegramBotResponse> {
    return telegramBotAction({ action: 'remove_webhook', token });
}

export async function startBotPolling(token: string): Promise<TelegramBotResponse> {
    return telegramBotAction({ action: 'start_polling', token });
}

export async function checkTrialExpiry(params: CheckTrialExpiryParams): Promise<CheckTrialExpiryResponse> {
    const { data } = await apiInstance.post<CheckTrialExpiryResponse>(TRIAL_EXPIRY_ENDPOINT, params);
    return data;
}

export async function uploadStoreImage(params: UploadStoreImageParams): Promise<UploadStoreImageResponse> {
    const formData = new FormData();
    formData.append('file', params.file);
    formData.append('storeId', params.storeId);
    formData.append('imageType', params.imageType);

    const { data } = await apiInstance.post<UploadStoreImageResponse>(STORE_IMAGE_ENDPOINT, formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    });

    ensureApiSuccess(data);
    return data;
}

export async function deleteStoreImage(
    storeId: string,
    imageType: 'logo' | 'banner',
): Promise<UploadStoreImageResponse> {
    const { data } = await apiInstance.delete<UploadStoreImageResponse>(
        createStoreImageDeleteUrl(storeId, imageType),
    );

    ensureApiSuccess(data);
    return data;
}
