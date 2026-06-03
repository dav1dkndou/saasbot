import { logger } from './logger';
import axios, { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { withAppBasePath } from './url-utils';

const DEFAULT_TIMEOUT = 30000;
const PAYMENT_TIMEOUT = 60000;

const SERVER_ERROR_STATUSES = new Set([500, 502, 503, 504]);

type EnhancedRequestError = Error & { status: number; code?: string };

function createEnhancedError(message: string, status: number, code?: string): EnhancedRequestError {
  const enhancedError = new Error(message) as EnhancedRequestError;
  enhancedError.status = status;
  enhancedError.code = code;
  return enhancedError;
}

function isPaymentOrSubscriptionRequest(url?: string): boolean {
  return Boolean(url && (url.includes('/payment') || url.includes('/subscription')));
}

function logHttpErrorStatus(status: number, url?: string): void {
  if (status === 401) {
    if (url?.includes('/api/super-admin/auth/verify')) {
      return;
    }

    logger.warn('[Axios] Unauthorized request:', url);
    return;
  }

  if (status === 403) {
    logger.warn('[Axios] Forbidden:', url);
    return;
  }

  if (status === 404) {
    logger.warn('[Axios] Not found:', url);
    return;
  }

  if (status === 429) {
    logger.warn('[Axios] Rate limited:', url);
    return;
  }

  if (SERVER_ERROR_STATUSES.has(status)) {
    logger.error('[Axios] Server error:', status, url);
  }
}

export const apiInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_APP_URL || '',
  timeout: DEFAULT_TIMEOUT,
  headers: {
    'Content-Type': 'application/json'
  }
});

function resolveRequestOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || '';
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
    }
  }

  return 'http://localhost:3000';
}

apiInstance.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (config.url?.startsWith('/api/')) {
      const absoluteUrl = `${resolveRequestOrigin()}${withAppBasePath(config.url)}`;
      config.baseURL = undefined;
      config.url = absoluteUrl;
    }

    if (isPaymentOrSubscriptionRequest(config.url)) {
      config.timeout = PAYMENT_TIMEOUT;
    }

    return config;
  },
  (error: AxiosError) => Promise.reject(error)
);

apiInstance.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: AxiosError<{ error?: string; message?: string }>) => {
    if (error.response) {
      const status = error.response.status;
      const message = error.response.data?.error || error.response.data?.message || error.message;

      logHttpErrorStatus(status, error.config?.url);
      return Promise.reject(createEnhancedError(message, status, error.code));
    }

    if (error.code === 'ECONNABORTED') {
      return Promise.reject(createEnhancedError('Request timeout. Please try again.', 408, 'TIMEOUT'));
    }

    if (!error.response) {
      return Promise.reject(createEnhancedError('Network error. Please check your connection.', 0, 'NETWORK_ERROR'));
    }

    return Promise.reject(error);
  }
);

export type ApiInstance = typeof apiInstance;
