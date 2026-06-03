'use client';

interface SafeFetchOptions extends RequestInit {
  timeout?: number;
  retries?: number;
  retryDelay?: number;
  expectJson?: boolean;
  logErrors?: boolean;
}

interface SafeFetchResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  status: number;
  isHtml?: boolean;
  isRedirect?: boolean;
  redirectUrl?: string;
}

type ParsedErrorPayload = {
  error?: string;
  message?: string;
};

const DEFAULT_TIMEOUT = 30000;
const DEFAULT_RETRIES = 1;
const DEFAULT_RETRY_DELAY = 1000;

function mergeHeaders(...headersList: Array<HeadersInit | undefined>): Headers {
  const headers = new Headers();

  headersList.forEach((entry) => {
    if (!entry) {
      return;
    }

    new Headers(entry).forEach((value, key) => {
      headers.set(key, value);
    });
  });

  return headers;
}

function isRedirectResponse(response: Response): boolean {
  return response.status >= 300 && response.status < 400;
}

function isHtmlText(text: string): boolean {
  const trimmed = text.trim();

  return (
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.includes('<title>') ||
    trimmed.includes('<body>')
  );
}

function buildErrorMessage(status: number, payload: ParsedErrorPayload | null | undefined): string {
  if (payload?.error) {
    return payload.error;
  }

  if (payload?.message) {
    return payload.message;
  }

  return `HTTP ${status}`;
}

function shouldStopRetry(error: Error): boolean {
  return error.name === 'AbortError' || error.message.includes('401');
}

async function parseJsonResponse<T>(text: string): Promise<T | undefined> {
  if (!text) {
    return undefined;
  }

  return JSON.parse(text) as T;
}

export async function safeFetch<T = unknown>(url: string, options: SafeFetchOptions = {}): Promise<SafeFetchResponse<T>> {
  const {
    timeout = DEFAULT_TIMEOUT,
    retries = DEFAULT_RETRIES,
    retryDelay = DEFAULT_RETRY_DELAY,
    expectJson = true,
    logErrors = true,
    ...fetchOptions
  } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      if (logErrors && attempt > 0) {
        console.warn(`[SafeFetch] Retry attempt ${attempt} for ${url}`);
      }

      const response = await fetch(url, {
        ...fetchOptions,
        signal: controller.signal,
        headers: mergeHeaders(
          {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          fetchOptions.headers
        )
      });

      if (isRedirectResponse(response)) {
        const redirectUrl = response.headers.get('location') || url;

        if (logErrors) {
          console.warn(`[SafeFetch] Redirect detected: ${url} -> ${redirectUrl}`);
        }

        return {
          success: false,
          error: 'Request was redirected (possible authentication issue)',
          status: response.status,
          isRedirect: true,
          redirectUrl
        };
      }

      const responseText = await response.text();

      if (expectJson && isHtmlText(responseText)) {
        if (logErrors) {
          console.error('[SafeFetch] HTML response received when expecting JSON:', {
            url,
            status: response.status,
            contentType: response.headers.get('content-type'),
            textPreview: responseText.substring(0, 200)
          });
        }

        const isLoginPage = responseText.includes('login') || responseText.includes('sign in');
        const isErrorPage = responseText.includes('error') || responseText.includes('404') || responseText.includes('500');

        return {
          success: false,
          error: isLoginPage
            ? 'Authentication required - redirected to login page'
            : isErrorPage
              ? 'Server returned error page instead of JSON'
              : 'Server returned HTML instead of JSON',
          status: response.status,
          isHtml: true
        };
      }

      if (expectJson) {
        try {
          const data = await parseJsonResponse<T & ParsedErrorPayload>(responseText);

          return {
            success: response.ok,
            data: response.ok ? (data as T | undefined) : undefined,
            error: response.ok ? undefined : buildErrorMessage(response.status, data),
            status: response.status
          };
        } catch (parseError) {
          if (logErrors) {
            console.error('[SafeFetch] JSON parse error:', {
              url,
              status: response.status,
              parseError: parseError instanceof Error ? parseError.message : parseError,
              responseText: responseText.substring(0, 500)
            });
          }

          return {
            success: false,
            error: `Invalid JSON response: ${parseError instanceof Error ? parseError.message : 'Parse error'}`,
            status: response.status
          };
        }
      }

      return {
        success: response.ok,
        data: responseText as T,
        error: response.ok ? undefined : `HTTP ${response.status}`,
        status: response.status
      };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (logErrors) {
        console.error(` [SafeFetch] Request failed (attempt ${attempt + 1}):`, {
          url,
          error: lastError.message,
          isAbortError: lastError.name === 'AbortError',
          isNetworkError: lastError.message.includes('fetch')
        });
      }

      if (shouldStopRetry(lastError)) {
        break;
      }

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelay * (attempt + 1)));
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  const errorMessage =
    lastError?.name === 'AbortError'
      ? `Request timeout after ${timeout}ms`
      : lastError?.message || 'Unknown fetch error';

  return {
    success: false,
    error: errorMessage,
    status: 0
  };
}

export async function safeApiCall<T = unknown>(url: string, options: SafeFetchOptions = {}): Promise<SafeFetchResponse<T>> {
  return safeFetch<T>(url, {
    ...options,
    expectJson: true,
    logErrors: true,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...options.headers
    }
  });
}

export async function safeSuperAdminApiCall<T = unknown>(url: string, options: SafeFetchOptions = {}): Promise<SafeFetchResponse<T>> {
  return safeFetch<T>(url, {
    ...options,
    expectJson: true,
    logErrors: true,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
      ...options.headers
    }
  });
}

export function handleSafeFetchResponse<T>(response: SafeFetchResponse<T>, onSuccess: (data: T) => void, onError: (error: string) => void): void {
  if (response.success && response.data !== undefined) {
    onSuccess(response.data);
  } else {
    let errorMessage = response.error || 'Unknown error';

    if (response.isHtml) {
      errorMessage = 'Server returned HTML page instead of data. This usually means you need to login again.';
    } else if (response.isRedirect) {
      errorMessage = 'Request was redirected. Please refresh the page and try again.';
    } else if (response.status === 401) {
      errorMessage = 'Authentication required. Please login again.';
    } else if (response.status === 403) {
      errorMessage = "Access denied. You don't have permission for this action.";
    } else if (response.status === 404) {
      errorMessage = 'Resource not found. The requested data may have been deleted.';
    } else if (response.status >= 500) {
      errorMessage = 'Server error. Please try again later.';
    }

    onError(errorMessage);
  }
}

export async function migrateFetchCall<T = unknown>(originalFetchCall: () => Promise<Response>, options: { logErrors?: boolean } = {}): Promise<SafeFetchResponse<T>> {
  try {
    const response = await originalFetchCall();
    const responseText = await response.text();

    if (isHtmlText(responseText)) {
      return {
        success: false,
        error: 'Server returned HTML instead of JSON',
        status: response.status,
        isHtml: true
      };
    }

    try {
      const data = await parseJsonResponse<T & ParsedErrorPayload>(responseText);

      return {
        success: response.ok,
        data: response.ok ? (data as T | undefined) : undefined,
        error: response.ok ? undefined : buildErrorMessage(response.status, data),
        status: response.status
      };
    } catch (parseError) {
      return {
        success: false,
        error: `JSON parse error: ${parseError instanceof Error ? parseError.message : 'Parse error'}`,
        status: response.status
      };
    }
  } catch (error) {
    if (options.logErrors) {
      console.error('[MigrateFetchCall] Error:', error);
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      status: 0
    };
  }
}
