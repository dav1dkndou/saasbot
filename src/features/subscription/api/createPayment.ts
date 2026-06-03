import { apiInstance } from '@/lib/axios';
import { CreatePaymentParams, CreatePaymentResponse } from '../types';
import { getPaymentGateway } from './getPaymentGateway';

const MAX_RETRIES = 3;
const RETRY_DELAY = 3000;
const REQUEST_TIMEOUT = 60000;

const SEKALIPAY_ENDPOINT = '/api/subscription/create-payment-sekalipay';
const SAKURUPIAH_ENDPOINT = '/api/subscription/create-payment-sakurupiah';

type GatewayName = 'sekalipay' | 'sakurupiah';

interface GatewayRequestResult {
    data: CreatePaymentResponse;
    status: number;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function getEndpoints(gateway: GatewayName): {
    primary: string;
    fallback: string;
} {
    if (gateway === 'sekalipay') {
        return {
            primary: SEKALIPAY_ENDPOINT,
            fallback: SAKURUPIAH_ENDPOINT,
        };
    }

    return {
        primary: SAKURUPIAH_ENDPOINT,
        fallback: SEKALIPAY_ENDPOINT,
    };
}

function isSakurupiahConfigured(): boolean {
    return Boolean(
        process.env.NEXT_PUBLIC_SAKURUPIAH_CONFIGURED &&
        process.env.NEXT_PUBLIC_SAKURUPIAH_CONFIGURED !== 'false'
    );
}

function shouldTryFallback(gateway: GatewayName): boolean {
    if (gateway === 'sekalipay') {
        return isSakurupiahConfigured();
    }

    return true;
}

function buildGatewayFallback(reason: string): CreatePaymentResponse {
    return {
        success: true,
        fallback: true,
        isTimeout: true,
        userMessage: `Payment gateway sedang bermasalah. ${reason}. Silakan coba lagi beberapa menit lagi atau hubungi support.`,
        error: reason,
    };
}

function isSekalipaySignatureError(message?: string, details?: string): boolean {
    const combined = [message, details].filter(Boolean).join(' | ');
    if (!combined) {
        return false;
    }

    return /invalid signature|invalid_signature|signature is required|missing_signature|tampered/i.test(combined);
}

function extractErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }

    return String(error);
}

async function requestGateway(
    endpoint: string,
    params: CreatePaymentParams
): Promise<GatewayRequestResult> {
    const response = await apiInstance.post<CreatePaymentResponse>(
        endpoint,
        {
            userId: params.userId,
            planSlug: params.planSlug,
        },
        {
            timeout: REQUEST_TIMEOUT,
            validateStatus: (statusCode) => statusCode < 600,
        }
    );

    return {
        data: response.data,
        status: response.status,
    };
}

async function createPaymentWithRetry(
    params: CreatePaymentParams,
    retryCount: number
): Promise<CreatePaymentResponse> {
    const { gateway } = await getPaymentGateway();
    const endpoints = getEndpoints(gateway);

    let result: GatewayRequestResult;

    try {
        result = await requestGateway(endpoints.primary, params);

        if (result.status >= 500) {
            if (
                gateway === 'sekalipay' &&
                isSekalipaySignatureError(result.data.error || result.data.userMessage, result.data.details)
            ) {
                return {
                    ...result.data,
                    success: false,
                    fallback: false,
                    error: result.data.error || result.data.details || 'Invalid Sekalipay signature configuration',
                };
            }

            if (!shouldTryFallback(gateway)) {
                return {
                    ...result.data,
                    success: false,
                    fallback: false,
                    error: result.data.error || 'Primary gateway failed and fallback gateway is not configured',
                };
            }

            const fallbackResult = await requestGateway(endpoints.fallback, params);
            if (fallbackResult.status >= 500 || !fallbackResult.data.success) {
                const fallbackReason =
                    fallbackResult.data.error || `Fallback gateway unavailable (${fallbackResult.status})`;
                return buildGatewayFallback(fallbackReason);
            }

            result = fallbackResult;
        }
    } catch (primaryError) {
        const primaryMessage = extractErrorMessage(primaryError);

        if (gateway === 'sekalipay' && isSekalipaySignatureError(primaryMessage)) {
            throw new Error(primaryMessage);
        }

        if (!shouldTryFallback(gateway)) {
            throw new Error(primaryMessage || 'Primary gateway failed and fallback gateway is not configured');
        }

        try {
            const fallbackResult = await requestGateway(endpoints.fallback, params);
            if (fallbackResult.status >= 500 || !fallbackResult.data.success) {
                const fallbackReason =
                    fallbackResult.data.error || `Fallback gateway unavailable (${fallbackResult.status})`;
                return buildGatewayFallback(fallbackReason);
            }

            result = fallbackResult;
        } catch (fallbackError) {
            const fallbackMessage = extractErrorMessage(fallbackError);
            return buildGatewayFallback(
                `Primary gateway failed (${primaryMessage}); fallback failed (${fallbackMessage})`
            );
        }
    }

    if (result.status === 202 && result.data.retry && retryCount < MAX_RETRIES) {
        await sleep(RETRY_DELAY);
        return createPaymentWithRetry(params, retryCount + 1);
    }

    if (result.data.fallback) {
        return {
            ...result.data,
            isTimeout: true,
            userMessage:
                'Payment gateway is experiencing delays. Your request has been recorded and will be processed manually. Please contact support if needed.',
        };
    }

    if (!result.data.success && result.data.error) {
        throw new Error(result.data.error);
    }

    return result.data;
}

export async function createPayment(params: CreatePaymentParams): Promise<CreatePaymentResponse> {
    return createPaymentWithRetry(params, 0);
}
