import { createHmac, timingSafeEqual } from 'crypto';

import { logger } from './logger';

const SEKALIPAY_API_KEY = process.env.SEKALIPAY_API_KEY || '';
const SEKALIPAY_SECRET_KEY = process.env.SEKALIPAY_SECRET_KEY || '';
const SEKALIPAY_BASE_URL = process.env.SEKALIPAY_BASE_URL || '';
const SEKALIPAY_CALLBACK_URL = process.env.SEKALIPAY_CALLBACK_URL || '';
const SEKALIPAY_PAYMENT_URL = process.env.SEKALIPAY_PAYMENT_URL || '';
const SEKALIPAY_HMAC_MODE = (process.env.SEKALIPAY_HMAC_MODE || 'body').toLowerCase();

const DEBUG_MODE = process.env.NODE_ENV === 'development' || process.env.SEKALIPAY_DEBUG === 'true';

type ValidationResponse = {
  ok: boolean;
  status: number;
  response: Response;
  rawText: string;
  contentType: string;
};

type RetryContext = {
  maxRetries: number;
  retryDelays: number[];
};

type Method = 'GET' | 'POST';
type JsonObject = Record<string, unknown>;

let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL_MS = 1500;
const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_RETRY_CONTEXT: RetryContext = {
  maxRetries: 3,
  retryDelays: [5000, 15000, 30000]
};

function devLog(message: string, payload?: unknown): void {
  if (!DEBUG_MODE) {
    return;
  }

  if (payload === undefined) {
    logger.dev(message);
    return;
  }

  logger.dev(message, payload);
}

async function throttleRequest(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    const waitMs = MIN_REQUEST_INTERVAL_MS - elapsed;
    devLog(`[Sekalipay] Throttling request, waiting ${waitMs}ms`);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastRequestTime = Date.now();
}

function getRetryAfter(response: Response): number | null {
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter) {
    const seconds = parseInt(retryAfter, 10);
    if (!isNaN(seconds)) return seconds * 1000;
  }
  return null;
}

function getRetryDelay(response: Response, retryCount: number, retryContext: RetryContext): number {
  const retryAfter = getRetryAfter(response);
  if (retryAfter !== null) {
    return retryAfter;
  }

  return retryContext.retryDelays[retryCount] ?? retryContext.retryDelays[retryContext.retryDelays.length - 1] ?? 5000;
}

function isHtmlResponse(contentType: string, rawText: string): boolean {
  return contentType.includes('text/html') || rawText.startsWith('<!DOCTYPE') || rawText.startsWith('<html');
}

async function fetchWithTimeout(url: string, options: RequestInit, timeout = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`Sekalipay API request timeout after ${timeout}ms`);
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function readResponse(response: Response): Promise<ValidationResponse> {
  const rawText = await response.text();
  const contentType = response.headers.get('content-type') || '';

  return {
    ok: response.ok,
    status: response.status,
    response,
    rawText,
    contentType
  };
}

function parseJson<T>(rawText: string): T {
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('Invalid JSON response from Sekalipay API');
  }
}

function buildPaymentRequestBody(params: SekalipayPaymentRequest): JsonObject {
  const requestBody: JsonObject = {
    merchant_ref_id: params.merchant_ref_id,
    amount: params.amount,
    payment_code: params.payment_code,
    customer_name: params.customer_name
  };

  if (params.customer_email) {
    requestBody.customer_email = params.customer_email;
  }

  if (params.customer_phone) {
    requestBody.customer_phone = params.customer_phone;
  }

  const callbackUrl = params.callback_url || SEKALIPAY_CALLBACK_URL;
  if (callbackUrl) {
    requestBody.callback_url = callbackUrl;
  }

  if (params.metadata) {
    requestBody.metadata = params.metadata;
  }

  return requestBody;
}

function buildSekalipayHeaders(signature?: string, timestamp?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-API-Key': SEKALIPAY_API_KEY,
    'User-Agent': 'SaasBot/1.0'
  };

  if (signature) {
    headers['X-Signature'] = signature;
  }

  if (timestamp) {
    headers['X-Timestamp'] = timestamp;
  }

  return headers;
}

interface SekalipayPaymentRequest {
  merchant_ref_id: string;
  amount: number;
  payment_code: 'BRIVA' | 'GOPAY' | 'QRIS' | 'QRIS_Customer' | string;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  callback_url?: string;
  metadata?: Record<string, unknown>;
}

interface SekalipayPaymentResponse {
  status: boolean;
  message: string;
  data: {
    merchant_ref_id: string;
    invoice: string;
    amount: number;
    fee: number;
    total: number;
    payment_code: string;
    payment_link: string;
    qr_link: string | null;
    expired_at: string;
    status: 'pending' | 'paid' | 'processed' | 'completed' | 'success' | 'canceled';
    is_sandbox: boolean;
  };
}

interface SekalipayStatusResponse {
  status: boolean;
  message: string;
  data: {
    merchant_ref_id: string;
    invoice: string;
    status: 'pending' | 'paid' | 'processed' | 'completed' | 'success' | 'canceled';
    amount: number;
    fee: number;
    total: number;
    payment_code: string;
    payment_link: string;
    qr_link: string | null;
    expired_at: string;
    created_at: string;
    paid_at: string | null;
  };
}

interface SekalipayMethodsResponse {
  status: boolean;
  message: string;
  data: Array<{
    payment_code: string;
    payment_name: string;
    payment_type: 'va' | 'ewallet' | 'qris';
    min_amount: number;
    max_amount: number;
    settlement_time: string;
    fee_info: {
      type: 'flat' | 'percent' | 'mixed';
      description: string;
    };
  }>;
}

interface SekalipayMerchantInfo {
  status: boolean;
  message: string;
  data: {
    merchant_code: string;
    nama_toko: string;
    saldo_tersedia: number;
    saldo_tertahan: number;
    status: 'active' | 'inactive';
  };
}

export function calculateSekalipaySignature(rawBodyJson: string, secretKey: string = SEKALIPAY_SECRET_KEY): string {
  return createHmac('sha256', secretKey).update(rawBodyJson).digest('hex');
}

function calculateSekalipayEnhancedSignature(rawBodyJson: string, timestamp: string, path: string = '/api/v1/gateway/payment', method: string = 'POST'): string {
  const stringToSign = `${method.toUpperCase()}|${path}|${rawBodyJson}|${timestamp}`;
  return createHmac('sha256', SEKALIPAY_SECRET_KEY).update(stringToSign).digest('hex');
}

export function validateSekalipayWebhook(requestBody: string | object, receivedSignature: string): boolean {
  try {
    const bodyText = typeof requestBody === 'string' ? requestBody : JSON.stringify(requestBody);
    const expectedSignature = calculateSekalipaySignature(bodyText);
    const signatureToCheck = String(receivedSignature || '').trim();

    if (!signatureToCheck) {
      return false;
    }

    const isValid =
      signatureToCheck.length === expectedSignature.length &&
      timingSafeEqual(Buffer.from(signatureToCheck), Buffer.from(expectedSignature));

    devLog('[Sekalipay][DEBUG] Webhook signature validation:', {
      received: signatureToCheck.substring(0, 16) + '...',
      expected: expectedSignature.substring(0, 16) + '...',
      valid: isValid
    });

    return isValid;
  } catch (error) {
    logger.error('[Sekalipay] Signature validation error:', error);
    return false;
  }
}

async function executeSekalipayRequest<T>(
  url: string,
  method: Method,
  headers: Record<string, string>,
  body?: string,
  timeout = DEFAULT_TIMEOUT_MS
): Promise<{ response: Response; parsed: T; rawText: string }> {
  await throttleRequest();

  const response = await fetchWithTimeout(
    url,
    {
      method,
      headers,
      body
    },
    timeout
  );

  const { rawText, contentType } = await readResponse(response);

  if (isHtmlResponse(contentType, rawText)) {
    const error = new Error('Sekalipay API returned HTML response instead of JSON');
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }

  const parsed = parseJson<T>(rawText);
  return { response, parsed, rawText };
}

function shouldRetryStatus(status: number): boolean {
  return status === 429;
}

function getStatusMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const msg = (data as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) {
      return msg;
    }
  }

  return fallback;
}

export async function createSekalipayPayment(
  params: SekalipayPaymentRequest,
  retryCount: number = 0
): Promise<SekalipayPaymentResponse> {
  const retryContext = DEFAULT_RETRY_CONTEXT;

  try {
    const requestBody = buildPaymentRequestBody(params);
    const bodyJson = JSON.stringify(requestBody);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const useEnhancedMode = SEKALIPAY_HMAC_MODE === 'enhanced';
    const signature = useEnhancedMode
      ? calculateSekalipayEnhancedSignature(bodyJson, timestamp)
      : calculateSekalipaySignature(bodyJson);

    devLog('[Sekalipay][DEBUG] Creating payment:', {
      merchant_ref_id: params.merchant_ref_id,
      amount: params.amount,
      payment_code: params.payment_code,
      url: SEKALIPAY_PAYMENT_URL,
      signatureMode: useEnhancedMode ? 'enhanced' : 'body',
      signaturePrefix: signature.substring(0, 16) + '...',
      retryAttempt: retryCount
    });

    try {
      const { response, parsed, rawText } = await executeSekalipayRequest<SekalipayPaymentResponse>(
        SEKALIPAY_PAYMENT_URL,
        'POST',
        buildSekalipayHeaders(signature, useEnhancedMode ? timestamp : undefined),
        bodyJson,
        DEFAULT_TIMEOUT_MS
      );

      devLog('[Sekalipay] Raw response text:', rawText);
      devLog('[Sekalipay][DEBUG] Response:', { status: response.status, ok: response.ok, data: parsed });

      if (!response.ok) {
        const message = getStatusMessage(parsed, `HTTP ${response.status}`);
        logger.error('[Sekalipay] Payment creation failed:', {
          status: response.status,
          message,
          data: parsed
        });

        if (shouldRetryStatus(response.status) && retryCount < retryContext.maxRetries) {
          const delay = getRetryDelay(response, retryCount, retryContext);
          logger.warn(
            `[Sekalipay] Rate limited. Retrying in ${delay}ms... (Attempt ${retryCount + 1}/${retryContext.maxRetries})`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          return createSekalipayPayment(params, retryCount + 1);
        }

        throw new Error(message);
      }

      logger.dev('[Sekalipay] Payment created:', parsed.data?.invoice);
      return parsed;
    } catch (error) {
      const status = (error as Error & { status?: number }).status;
      if (status === 429 && retryCount < retryContext.maxRetries) {
        const fallbackDelay = retryContext.retryDelays[retryCount] ?? 5000;
        logger.warn(
          `[Sekalipay] Rate limited (HTML/invalid response). Retrying in ${fallbackDelay}ms... (Attempt ${retryCount + 1}/${retryContext.maxRetries})`
        );
        await new Promise((resolve) => setTimeout(resolve, fallbackDelay));
        return createSekalipayPayment(params, retryCount + 1);
      }

      throw error;
    }
  } catch (error) {
    logger.error('[Sekalipay] Create payment error:', error);
    throw error;
  }
}

export async function getSekalipayPaymentStatus(merchant_ref_id: string, retryCount: number = 0): Promise<SekalipayStatusResponse> {
  const retryContext = DEFAULT_RETRY_CONTEXT;

  try {
    devLog('[Sekalipay][DEBUG] Checking payment status:', {
      merchant_ref_id,
      retryAttempt: retryCount
    });

    try {
      const { response, parsed, rawText } = await executeSekalipayRequest<SekalipayStatusResponse>(
        `${SEKALIPAY_PAYMENT_URL}/${encodeURIComponent(merchant_ref_id)}`,
        'GET',
        buildSekalipayHeaders(),
        undefined,
        DEFAULT_TIMEOUT_MS
      );

      devLog('[Sekalipay] Raw status response text:', rawText);
      devLog('[Sekalipay][DEBUG] Status response:', {
        status: response.status,
        data: parsed
      });

      if (!response.ok) {
        logger.error('[Sekalipay] Status check failed:', {
          status: response.status,
          message: parsed.message
        });

        if (shouldRetryStatus(response.status) && retryCount < retryContext.maxRetries) {
          const delay = getRetryDelay(response, retryCount, retryContext);
          logger.warn(
            `[Sekalipay] Status check rate limited. Retrying in ${delay}ms... (Attempt ${retryCount + 1}/${retryContext.maxRetries})`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          return getSekalipayPaymentStatus(merchant_ref_id, retryCount + 1);
        }

        throw new Error(parsed.message || `HTTP ${response.status}`);
      }

      logger.dev('[Sekalipay] Payment status:', parsed.data?.status);
      return parsed;
    } catch (error) {
      const status = (error as Error & { status?: number }).status;
      if (status === 429 && retryCount < retryContext.maxRetries) {
        const fallbackDelay = retryContext.retryDelays[retryCount] ?? 5000;
        logger.warn(
          `[Sekalipay] Status check rate limited (HTML/invalid response). Retrying in ${fallbackDelay}ms... (Attempt ${retryCount + 1}/${retryContext.maxRetries})`
        );
        await new Promise((resolve) => setTimeout(resolve, fallbackDelay));
        return getSekalipayPaymentStatus(merchant_ref_id, retryCount + 1);
      }

      throw error;
    }
  } catch (error) {
    logger.error('[Sekalipay] Status check error:', error);
    throw error;
  }
}

export async function getSekalipayPaymentMethods(): Promise<SekalipayMethodsResponse> {
  try {
    devLog('[Sekalipay][DEBUG] Fetching payment methods');

    const { response, parsed } = await executeSekalipayRequest<SekalipayMethodsResponse>(
      `${SEKALIPAY_BASE_URL}/payment-methods`,
      'GET',
      buildSekalipayHeaders(),
      undefined,
      DEFAULT_TIMEOUT_MS
    );

    devLog('[Sekalipay][DEBUG] Payment methods:', {
      count: parsed.data?.length || 0,
      methods: parsed.data?.map((method) => method.payment_code)
    });

    if (!response.ok) {
      logger.error('[Sekalipay] Failed to fetch payment methods:', {
        status: response.status,
        message: parsed.message
      });

      throw new Error(parsed.message || `HTTP ${response.status}`);
    }

    return parsed;
  } catch (error) {
    logger.error('[Sekalipay] Payment methods error:', error);
    throw error;
  }
}

export async function getSekalipayMerchantInfo(): Promise<SekalipayMerchantInfo> {
  try {
    devLog('[Sekalipay][DEBUG] Fetching merchant info');

    const { response, parsed } = await executeSekalipayRequest<SekalipayMerchantInfo>(
      `${SEKALIPAY_BASE_URL}/merchant/info`,
      'GET',
      buildSekalipayHeaders(),
      undefined,
      DEFAULT_TIMEOUT_MS
    );

    devLog('[Sekalipay][DEBUG] Merchant info:', {
      merchant_code: parsed.data?.merchant_code,
      nama_toko: parsed.data?.nama_toko,
      saldo_tersedia: parsed.data?.saldo_tersedia,
      status: parsed.data?.status
    });

    if (!response.ok) {
      logger.error('[Sekalipay] Failed to fetch merchant info:', {
        status: response.status,
        message: parsed.message
      });

      throw new Error(parsed.message || `HTTP ${response.status}`);
    }

    return parsed;
  } catch (error) {
    logger.error('[Sekalipay] Merchant info error:', error);
    throw error;
  }
}

export const SEKALIPAY_CONFIG = {
  MERCHANT_ID: process.env.SEKALIPAY_MERCHANT_ID || '',
  BASE_URL: SEKALIPAY_BASE_URL,
  CALLBACK_URL: SEKALIPAY_CALLBACK_URL,
  DEBUG_MODE
};
