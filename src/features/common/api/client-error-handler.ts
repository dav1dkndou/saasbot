import { toast } from 'sonner';

export interface ApiErrorResponse {
  message: string;
  status: number;
  code?: string;
}

type EnhancedError = Error & {
  status?: number;
  code?: string;
};

const DEFAULT_ERROR_MESSAGE = 'An error occurred';

const HTTP_ERROR_MESSAGES: Record<number, string> = {
  401: 'Session expired. Please login again.',
  403: 'You do not have permission to perform this action.',
  429: 'Too many requests. Please wait a moment.',
};

const CODE_ERROR_MESSAGES: Record<string, string> = {
  TIMEOUT: 'Request timeout. Please try again.',
  NETWORK_ERROR: 'Network error. Please check your connection.',
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const toEnhancedError = (error: unknown): EnhancedError | null => {
  if (error instanceof Error) {
    return error as EnhancedError;
  }

  return null;
};

const getStatusMessage = (status?: number): string | null => {
  if (typeof status !== 'number') {
    return null;
  }

  return HTTP_ERROR_MESSAGES[status] ?? null;
};

const getCodeMessage = (code?: string): string | null => {
  if (!code) {
    return null;
  }

  return CODE_ERROR_MESSAGES[code] ?? null;
};

export function handleApiError(error: unknown, fallbackMessage = DEFAULT_ERROR_MESSAGE): void {
  toast.error(extractErrorMessage(error, fallbackMessage));
}

export function extractErrorMessage(error: unknown, fallback = DEFAULT_ERROR_MESSAGE): string {
  if (!error) {
    return fallback;
  }

  if (typeof error === 'string') {
    return error;
  }

  const enhanced = toEnhancedError(error);
  if (enhanced) {
    const statusMessage = getStatusMessage(enhanced.status);
    if (statusMessage) {
      return statusMessage;
    }

    const codeMessage = getCodeMessage(enhanced.code);
    if (codeMessage) {
      return codeMessage;
    }

    return enhanced.message || fallback;
  }

  if (isRecord(error)) {
    if (typeof error.message === 'string') {
      return error.message;
    }

    if (typeof error.error === 'string') {
      return error.error;
    }
  }

  return fallback;
}

export function isHttpError(error: unknown, status: number): boolean {
  const enhanced = toEnhancedError(error);
  return enhanced?.status === status;
}

export function isAuthError(error: unknown): boolean {
  return isHttpError(error, 401);
}

export function isForbiddenError(error: unknown): boolean {
  return isHttpError(error, 403);
}

export function isNotFoundError(error: unknown): boolean {
  return isHttpError(error, 404);
}

export function isRateLimitError(error: unknown): boolean {
  return isHttpError(error, 429);
}

export function isServerError(error: unknown): boolean {
  const enhanced = toEnhancedError(error);
  const status = enhanced?.status;
  return typeof status === 'number' && status >= 500 && status < 600;
}
