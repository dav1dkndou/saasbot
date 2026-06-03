import { apiInstance } from '@/lib/axios'
import type {
  CreateOrderParams,
  CreateOrderResult,
  PaymentMethod,
  StorefrontData,
  StorefrontOrder,
  StorefrontOrdersResult
} from '@/services/storefront/types'

const ERROR_MESSAGE = 'Failed to process storefront request'

const ENDPOINTS = {
  storefront: '/api/storefront',
  orders: '/api/storefront/orders',
  createOrder: '/api/storefront/orders/create',
  createPayment: '/api/storefront/orders/create-payment',
  checkPayment: '/api/storefront/orders/check-payment',
  cancelOrder: '/api/storefront/orders/cancel',
  paymentMethods: '/api/storefront/payment-methods',
  generateOtp: '/api/storefront/generate-otp',
  verifyOtp: '/api/storefront/verify-otp',
  logout: '/api/storefront/logout',
  sessionRefresh: '/api/storefront/session/refresh',
  sessionStatus: '/api/storefront/session/status'
} as const

interface ApiResponse {
  success: boolean
  error?: string
}

type ApiResult<T> = T & ApiResponse

interface CreatePaymentResult {
  paymentUrl?: string
  qrCode?: string
  virtualAccount?: string
}

interface PaymentStatusResult {
  status: string
  paymentStatus: string
}

interface GenerateOtpResult {
  expires_in?: number
  customer_name?: string
}

interface VerifyOtpCustomer {
  id: string
  telegram_id: number
  username: string
  first_name: string
  last_name: string
  balance: number
  total_orders: number
}

interface VerifyOtpResult {
  redirect_url?: string
  customer?: VerifyOtpCustomer
}

interface StorefrontOrderDetailResult {
  order: StorefrontOrder
}

interface StorefrontPaymentMethodsResult {
  methods?: PaymentMethod[]
}

export interface SessionRefreshResult {
  success: boolean
  expiresIn?: number
}

export interface SessionStatusResult {
  isIdle?: boolean
  expiresIn?: number
  needsRefresh?: boolean
}

function ensureSuccess(data: ApiResponse): void {
  if (!data.success) {
    throw new Error(data.error || ERROR_MESSAGE)
  }
}

function normalizeRequiredString(value: string, fieldName: string): string {
  const normalized = value.trim()
  if (!normalized) {
    throw new Error(`${fieldName} is required`)
  }

  return normalized
}

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

async function getRequest<T>(url: string): Promise<ApiResult<T>> {
  const { data } = await apiInstance.get<ApiResult<T>>(url)
  ensureSuccess(data)
  return data
}

async function postRequest<T, P = Record<string, never>>(url: string, payload?: P): Promise<ApiResult<T>> {
  const { data } = await apiInstance.post<ApiResult<T>>(url, payload)
  ensureSuccess(data)
  return data
}

export async function fetchStorefront(slug: string): Promise<StorefrontData> {
  const normalizedSlug = normalizeRequiredString(slug, 'slug')
  return getRequest<StorefrontData>(`${ENDPOINTS.storefront}/${encodeURIComponent(normalizedSlug)}`)
}

export async function fetchStorefrontOrders(params?: {
  page?: number
  limit?: number
  status?: string
}): Promise<StorefrontOrdersResult> {
  const queryParams = new URLSearchParams()

  if (params?.page) {
    queryParams.set('page', String(params.page))
  }

  if (params?.limit) {
    queryParams.set('limit', String(params.limit))
  }

  if (params?.status) {
    queryParams.set('status', params.status)
  }

  return getRequest<StorefrontOrdersResult>(withQuery(ENDPOINTS.orders, queryParams))
}

export async function fetchStorefrontOrder(orderId: string): Promise<StorefrontOrder> {
  const normalizedOrderId = normalizeRequiredString(orderId, 'orderId')
  const result = await getRequest<StorefrontOrderDetailResult>(
    `${ENDPOINTS.orders}/${encodeURIComponent(normalizedOrderId)}`
  )

  return result.order
}

export async function fetchPaymentMethods(storeId?: string): Promise<PaymentMethod[]> {
  const queryParams = new URLSearchParams()

  if (storeId?.trim()) {
    queryParams.set('storeId', storeId.trim())
  }

  const result = await getRequest<StorefrontPaymentMethodsResult>(withQuery(ENDPOINTS.paymentMethods, queryParams))
  return result.methods ?? []
}

export async function createOrder(params: CreateOrderParams): Promise<CreateOrderResult> {
  return postRequest<CreateOrderResult, CreateOrderParams>(ENDPOINTS.createOrder, params)
}

export async function createPayment(orderId: string, paymentMethod: string): Promise<CreatePaymentResult> {
  const normalizedOrderId = normalizeRequiredString(orderId, 'orderId')
  const normalizedPaymentMethod = normalizeRequiredString(paymentMethod, 'paymentMethod')

  return postRequest<CreatePaymentResult, { orderId: string; paymentMethod: string }>(ENDPOINTS.createPayment, {
    orderId: normalizedOrderId,
    paymentMethod: normalizedPaymentMethod
  })
}

export async function checkPaymentStatus(orderId: string): Promise<PaymentStatusResult> {
  const normalizedOrderId = normalizeRequiredString(orderId, 'orderId')

  return postRequest<PaymentStatusResult, { orderId: string }>(ENDPOINTS.checkPayment, {
    orderId: normalizedOrderId
  })
}

export async function cancelOrder(orderId: string): Promise<void> {
  const normalizedOrderId = normalizeRequiredString(orderId, 'orderId')

  await postRequest<Record<string, never>, { orderId: string }>(ENDPOINTS.cancelOrder, {
    orderId: normalizedOrderId
  })
}

export async function generateOtp(telegram_id: string, bot_slug: string): Promise<GenerateOtpResult> {
  const normalizedTelegramId = normalizeRequiredString(telegram_id, 'telegram_id')
  const normalizedBotSlug = normalizeRequiredString(bot_slug, 'bot_slug')

  return postRequest<GenerateOtpResult, { telegram_id: string; bot_slug: string }>(ENDPOINTS.generateOtp, {
    telegram_id: normalizedTelegramId,
    bot_slug: normalizedBotSlug
  })
}

export async function verifyOtp(
  telegram_id: string,
  bot_slug: string,
  otp_code: string
): Promise<VerifyOtpResult> {
  const normalizedTelegramId = normalizeRequiredString(telegram_id, 'telegram_id')
  const normalizedBotSlug = normalizeRequiredString(bot_slug, 'bot_slug')
  const normalizedOtpCode = normalizeRequiredString(otp_code, 'otp_code')

  return postRequest<VerifyOtpResult, { telegram_id: string; bot_slug: string; otp_code: string }>(
    ENDPOINTS.verifyOtp,
    {
      telegram_id: normalizedTelegramId,
      bot_slug: normalizedBotSlug,
      otp_code: normalizedOtpCode
    }
  )
}

export async function storefrontLogout(): Promise<void> {
  await postRequest<Record<string, never>>(ENDPOINTS.logout)
}

export async function refreshStorefrontSession(botSlug: string): Promise<SessionRefreshResult> {
  const normalizedBotSlug = normalizeRequiredString(botSlug, 'botSlug')

  return postRequest<SessionRefreshResult, { bot_slug: string }>(ENDPOINTS.sessionRefresh, {
    bot_slug: normalizedBotSlug
  })
}

export async function getStorefrontSessionStatus(botSlug: string): Promise<SessionStatusResult> {
  const normalizedBotSlug = normalizeRequiredString(botSlug, 'botSlug')
  const queryParams = new URLSearchParams({ bot_slug: normalizedBotSlug })

  const result = await getRequest<SessionStatusResult>(withQuery(ENDPOINTS.sessionStatus, queryParams))
  return {
    isIdle: result.isIdle,
    expiresIn: result.expiresIn,
    needsRefresh: result.needsRefresh
  }
}
