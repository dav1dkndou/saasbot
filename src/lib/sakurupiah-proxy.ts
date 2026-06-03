/* eslint-disable @typescript-eslint/no-explicit-any */

import { createHmac } from 'crypto';
import fetch from 'node-fetch';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

import { logger } from './logger';

const SAKURUPIAH_API_ID = process.env.SAKURUPIAH_API_ID || '';
const SAKURUPIAH_API_KEY = process.env.SAKURUPIAH_API_KEY || '';
const SAKURUPIAH_BASE_URL = process.env.SAKURUPIAH_BASE_URL || '';
const SAKURUPIAH_CALLBACK_URL = process.env.SAKURUPIAH_CALLBACK_URL || '';
const SAKURUPIAH_RETURN_URL = process.env.SAKURUPIAH_RETURN_URL || '';
const SAKURUPIAH_PROXY_URL = process.env.SAKURUPIAH_PROXY_URL || process.env.FIXIE_URL || '';
const PROXY_TIMEOUT = Number.parseInt(process.env.SAKURUPIAH_PROXY_TIMEOUT || '30000', 10);
const BYPASS_PROXY = process.env.SAKURUPIAH_BYPASS_PROXY === 'true';
const DEBUG_MODE = process.env.NODE_ENV === 'development' || process.env.SAKURUPIAH_DEBUG === 'true';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';
type ProxyAgent = HttpsProxyAgent<string> | SocksProxyAgent;
type RequestBody = Record<string, unknown>;

interface SakurupiahRequestOptions {
  method: HttpMethod;
  endpoint: string;
  body?: RequestBody;
  headers?: Record<string, string>;
  timeout?: number;
}

interface SakurupiahResponse<T = Record<string, any>> {
  success: boolean;
  data?: T;
  error?: string;
  status?: number;
  response_time?: number;
}

interface ConnectionAttempt {
  useProxy: boolean;
  description: string;
}

interface PerformRequestOptions {
  method: HttpMethod;
  url: string;
  body?: RequestBody;
  headers: Record<string, string>;
  timeout: number;
  useProxy: boolean;
}

interface InvoiceRequest {
  user_id: number;
  ref_id: string;
  method: string;
  amount: number;
  phone: string;
  name?: string;
  email?: string;
  merchant_fee?: number;
  expired?: string;
  produk?: string[];
  qty?: string[];
  harga?: string[];
  size?: string[];
  note?: string[];
}

interface TestProxyResult {
  proxy_working: boolean;
  direct_ip?: string;
  proxy_ip?: string;
  error?: string;
}

function maskProxyUrl(url: string | null): string | null {
  if (!url) {
    return null;
  }

  return url.replace(/\/\/.*@/, '//***@');
}

function ensureProxyProtocol(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('socks://') || url.startsWith('socks5://')) {
    return url;
  }

  return `http://${url}`;
}

function createProxyAgent(): ProxyAgent | null {
  if (!SAKURUPIAH_PROXY_URL) {
    if (DEBUG_MODE) {
      logger.dev('[SakurupiahProxy] No proxy URL configured, using direct connection');
    }

    return null;
  }

  try {
    const proxyUrl = ensureProxyProtocol(SAKURUPIAH_PROXY_URL);

    if (DEBUG_MODE) {
      logger.dev('[SakurupiahProxy] Configured proxy URL format:', maskProxyUrl(proxyUrl));
    }

    if (proxyUrl.startsWith('socks://') || proxyUrl.startsWith('socks5://')) {
      const agent = new SocksProxyAgent(proxyUrl);

      if (DEBUG_MODE) {
        logger.dev('[SakurupiahProxy] Using SOCKS proxy:', maskProxyUrl(proxyUrl));
      }

      return agent;
    }

    const agent = new HttpsProxyAgent(proxyUrl);

    if (DEBUG_MODE) {
      logger.dev('[SakurupiahProxy] Using HTTPS proxy:', maskProxyUrl(proxyUrl));
    }

    return agent;
  } catch (error) {
    logger.error('[SakurupiahProxy] Failed to create proxy agent:', error);
    return null;
  }
}

function generateSignature(apiId: string, method: string, merchantRef: string, amount: string, apiKey: string): string {
  return createHmac('sha256', apiKey).update(`${apiId}${method}${merchantRef}${amount}`).digest('hex');
}

function buildUrl(endpoint: string): string {
  if (endpoint.startsWith('http')) {
    return endpoint;
  }

  const separator = endpoint.startsWith('/') ? '' : '/';
  return `${SAKURUPIAH_BASE_URL}${separator}${endpoint}`;
}

function getConnectionAttempts(): ConnectionAttempt[] {
  if (BYPASS_PROXY) {
    if (DEBUG_MODE) {
      logger.dev('[SakurupiahProxy] Proxy bypass enabled, using direct connection only');
    }

    return [{ useProxy: false, description: 'direct (bypassed)' }];
  }

  if (SAKURUPIAH_PROXY_URL) {
    return [
      { useProxy: true, description: 'proxy' },
      { useProxy: false, description: 'direct' }
    ];
  }

  return [{ useProxy: false, description: 'direct' }];
}

function buildRequestHeaders(method: HttpMethod, body: RequestBody | undefined, headers: Record<string, string>): Record<string, string> {
  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${SAKURUPIAH_API_KEY}`,
    'Cache-Control': 'no-cache',
    'User-Agent': 'SaaS-SakurupiahProxy/1.0',
    ...headers
  };

  const ipHeaders = [
    'X-Forwarded-For',
    'X-Real-IP',
    'X-Originating-IP',
    'X-Client-IP',
    'CF-Connecting-IP',
    'True-Client-IP',
    'X-Forwarded-Host',
    'X-Original-Forwarded-For'
  ];

  ipHeaders.forEach((name) => {
    delete requestHeaders[name];
  });

  if (method === 'POST' && body) {
    requestHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
  }

  return requestHeaders;
}

function toUrlEncodedBody(body: RequestBody): string {
  const params = new URLSearchParams();

  Object.entries(body).forEach(([key, rawValue]) => {
    if (rawValue === undefined || rawValue === null) {
      return;
    }

    if (Array.isArray(rawValue)) {
      rawValue.forEach((item) => {
        if (item !== undefined && item !== null) {
          params.append(key, String(item));
        }
      });
      return;
    }

    params.append(key, String(rawValue));
  });

  return params.toString();
}

async function parseResponseData(response: Awaited<ReturnType<typeof fetch>>): Promise<unknown> {
  const contentType = response.headers.get('content-type');

  if (contentType?.includes('application/json')) {
    return response.json();
  }

  return response.text();
}

function extractErrorMessage(responseData: unknown, status: number, statusText: string): string {
  if (responseData && typeof responseData === 'object') {
    const payload = responseData as Record<string, unknown>;
    const fromPayload = payload.message || payload.error || payload.msg;

    if (typeof fromPayload === 'string' && fromPayload.trim()) {
      return fromPayload;
    }
  }

  return `HTTP ${status}: ${statusText}`;
}

async function performRequest<T = unknown>(options: PerformRequestOptions): Promise<SakurupiahResponse<T>> {
  const { method, url, body, headers, timeout, useProxy } = options;
  const startTime = Date.now();
  const agent = useProxy ? createProxyAgent() : null;

  if (useProxy && !agent) {
    throw new Error('Proxy agent creation failed');
  }

  const requestHeaders = buildRequestHeaders(method, body, headers);

  if (DEBUG_MODE) {
    logger.dev(`[SakurupiahProxy] ${useProxy ? 'Proxy' : 'Direct'} request headers:`, requestHeaders);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    type NodeFetchOptions = NonNullable<Parameters<typeof fetch>[1]> & { agent?: ProxyAgent };

    const fetchOptions: NodeFetchOptions = {
      method,
      headers: requestHeaders,
      redirect: 'follow',
      signal: controller.signal
    };

    if (useProxy && agent) {
      fetchOptions.agent = agent;

      if (DEBUG_MODE) {
        logger.dev('[SakurupiahProxy] Using proxy agent');
      }
    }

    if (method === 'POST' && body) {
      fetchOptions.body = toUrlEncodedBody(body);

      if (DEBUG_MODE) {
        logger.dev('[SakurupiahProxy] URL-encoded body:', fetchOptions.body);
      }
    }

    const response = await fetch(url, fetchOptions);
    const responseData = await parseResponseData(response);
    const responseTime = Date.now() - startTime;

    if (DEBUG_MODE) {
      logger.dev(
        `[SakurupiahProxy] ${useProxy ? 'Proxy' : 'Direct'} response: ${response.status} ${response.statusText} (${responseTime}ms)`
      );
      if (responseData !== undefined && responseData !== null) {
        logger.dev(
          '[SakurupiahProxy] Response data:',
          typeof responseData === 'string' ? responseData : JSON.stringify(responseData)
        );
      }
    }

    if (response.ok) {
      return {
        success: true,
        data: responseData as T,
        status: response.status,
        response_time: responseTime
      };
    }

    const errorMessage = extractErrorMessage(responseData, response.status, response.statusText);
    logger.error(`[SakurupiahProxy] ${useProxy ? 'Proxy' : 'Direct'} API error: ${errorMessage}`);

    return {
      success: false,
      error: errorMessage,
      status: response.status,
      response_time: responseTime,
      data: responseData as T
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;
    const message = error instanceof Error ? error.message : String(error);
    const isTimeout = error instanceof Error && error.name === 'AbortError';

    if (isTimeout) {
      logger.error(`[SakurupiahProxy] ${useProxy ? 'Proxy' : 'Direct'} request timeout after ${timeout}ms`);

      return {
        success: false,
        error: `Request timeout after ${timeout}ms`,
        response_time: responseTime
      };
    }

    logger.error(`[SakurupiahProxy] ${useProxy ? 'Proxy' : 'Direct'} request failed:`, message);

    return {
      success: false,
      error: message || 'Network error',
      response_time: responseTime
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function sakurupiahRequest<T = Record<string, any>>(options: SakurupiahRequestOptions): Promise<SakurupiahResponse<T>> {
  const startTime = Date.now();
  const { method, endpoint, body, headers = {}, timeout = PROXY_TIMEOUT } = options;
  const url = buildUrl(endpoint);
  const attempts = getConnectionAttempts();

  if (DEBUG_MODE) {
    logger.dev(`[SakurupiahProxy] ${method} ${url}`);
    if (body) {
      logger.dev('[SakurupiahProxy] Request body:', JSON.stringify(body));
    }
  }

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];

    if (DEBUG_MODE) {
      logger.dev(`[SakurupiahProxy] Attempt ${i + 1}/${attempts.length}: ${attempt.description}`);
    }

    try {
      const result = await performRequest<T>({
        method,
        url,
        body,
        headers,
        timeout,
        useProxy: attempt.useProxy
      });

      if (result.success || i === attempts.length - 1) {
        return result;
      }

      if (result.status === 407) {
        logger.warn('[SakurupiahProxy] Proxy authentication failed, trying next connection method');
        continue;
      }

      return result;
    } catch (error) {
      if (i < attempts.length - 1) {
        logger.warn(
          `[SakurupiahProxy] ${attempt.description} connection failed:`,
          error instanceof Error ? error.message : String(error),
          '- trying next method'
        );
        continue;
      }

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        response_time: Date.now() - startTime
      };
    }
  }

  return {
    success: false,
    error: 'All connection attempts failed',
    response_time: Date.now() - startTime
  };
}

export async function createSakurupiahInvoice(data: InvoiceRequest) {
  const merchantFee = data.merchant_fee ?? 1;
  const name = data.name || 'Customer';
  const email = data.email || 'customer@example.com';
  const signature = generateSignature(SAKURUPIAH_API_ID, data.method, data.ref_id, String(data.amount), SAKURUPIAH_API_KEY);

  const requestBody: RequestBody = {
    api_id: SAKURUPIAH_API_ID,
    method: data.method,
    name,
    email,
    phone: data.phone,
    amount: String(data.amount),
    merchant_fee: String(merchantFee),
    merchant_ref: data.ref_id,
    expired: data.expired || '24',
    callback_url: SAKURUPIAH_CALLBACK_URL,
    return_url: SAKURUPIAH_RETURN_URL,
    signature
  };

  if (data.produk && data.qty && data.harga) {
    requestBody.produk = data.produk;
    requestBody.qty = data.qty;
    requestBody.harga = data.harga;
  }

  if (data.size) {
    requestBody.size = data.size;
  }

  if (data.note) {
    requestBody.note = data.note;
  }

  logger.dev('[SakurupiahProxy] Creating invoice with request body:', {
    ...requestBody,
    signature: `${signature.slice(0, 8)}...`
  });

  const result = await sakurupiahRequest({
    method: 'POST',
    endpoint: '/create.php',
    body: requestBody
  });

  if (!result.success) {
    logger.error('[SakurupiahProxy] Invoice creation failed:', {
      error: result.error,
      status: result.status,
      sent_body: requestBody
    });
  }

  return result;
}

export async function createQRISPayment(data: { user_id: number; ref_id: string; amount: number; phone: string }) {
  return createSakurupiahInvoice({
    ...data,
    method: 'QRIS'
  });
}

export async function getSakurupiahTransactionStatus(trx_id: string) {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/status-transaction.php',
    body: {
      api_id: SAKURUPIAH_API_ID,
      method: 'status',
      trx_id
    }
  });
}

export async function getSakurupiahQR(merchant_ref: string) {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/transaction.php',
    body: {
      api_id: SAKURUPIAH_API_ID,
      method: 'transaction',
      merchant_ref
    }
  });
}

export async function getSakurupiahStatus(trx_id: string) {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/status-transaction.php',
    body: {
      api_id: SAKURUPIAH_API_ID,
      method: 'status',
      trx_id
    }
  });
}

export async function getSakurupiahInvoiceStatus(invoice: string) {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/transaction.php',
    body: {
      api_id: SAKURUPIAH_API_ID,
      merchant_ref: invoice
    }
  });
}

export async function getSakurupiahTransactionDetails(trx_id: string) {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/transaction.php',
    body: {
      api_id: SAKURUPIAH_API_ID,
      method: 'transaction',
      trx_id
    }
  });
}

export async function getSakurupiahPaymentMethods() {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/list-payment.php',
    body: {
      api_id: SAKURUPIAH_API_ID,
      method: 'list'
    }
  });
}

export async function getSakurupiahBalance() {
  return sakurupiahRequest({
    method: 'POST',
    endpoint: '/check_balance.php',
    body: {
      api_id: SAKURUPIAH_API_ID
    }
  });
}

export async function testSakurupiahProxy(): Promise<TestProxyResult> {
  try {
    logger.dev('[SakurupiahProxy] Testing proxy connectivity...');

    const result = await sakurupiahRequest({
      method: 'POST',
      endpoint: '/check_balance.php',
      body: {
        api_id: SAKURUPIAH_API_ID
      },
      timeout: 10000
    });

    return {
      proxy_working: result.success,
      error: result.error
    };
  } catch (error) {
    return {
      proxy_working: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export const SakurupiahProxyConfig = {
  SAKURUPIAH_BASE_URL,
  SAKURUPIAH_PROXY_URL: maskProxyUrl(SAKURUPIAH_PROXY_URL),
  PROXY_TIMEOUT,
  BYPASS_PROXY,
  DEBUG_MODE,
  API_ID_CONFIGURED: Boolean(SAKURUPIAH_API_ID),
  API_KEY_CONFIGURED: Boolean(SAKURUPIAH_API_KEY),
  CALLBACK_URL: SAKURUPIAH_CALLBACK_URL,
  RETURN_URL: SAKURUPIAH_RETURN_URL
};
