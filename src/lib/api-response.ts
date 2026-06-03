import { logger } from './logger';
import { NextResponse } from 'next/server'

export interface ApiSuccessResponse<T = unknown> {
  success: true
  data: T
  message?: string
  meta?: {
    page?: number
    perPage?: number
    total?: number
    totalPages?: number
  }
}

export interface ApiErrorResponse {
  success: false
  error: string
  message?: string
  code?: string
  details?: Record<string, unknown>
}

export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse

export const ErrorCodes = {
  // Authentication
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  INVALID_TOKEN: 'INVALID_TOKEN',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',

  // Validation
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  MISSING_REQUIRED_FIELD: 'MISSING_REQUIRED_FIELD',
  INVALID_INPUT: 'INVALID_INPUT',

  // Resources
  NOT_FOUND: 'NOT_FOUND',
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  CONFLICT: 'CONFLICT',

  // Business Logic
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
  LIMIT_EXCEEDED: 'LIMIT_EXCEEDED',
  SUBSCRIPTION_REQUIRED: 'SUBSCRIPTION_REQUIRED',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  OUT_OF_STOCK: 'OUT_OF_STOCK',

  // Payment
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_EXPIRED: 'PAYMENT_EXPIRED',
  PAYMENT_CANCELLED: 'PAYMENT_CANCELLED',

  // Server
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  TIMEOUT: 'TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
} as const

export type ErrorCode = typeof ErrorCodes[keyof typeof ErrorCodes]

type SuccessResponseOptions = {
  message?: string
  status?: number
  meta?: ApiSuccessResponse['meta']
}

type ErrorResponseOptions = {
  message?: string
  code?: ErrorCode
  status?: number
  details?: Record<string, unknown>
}

const DEFAULT_SUCCESS_STATUS = 200
const DEFAULT_ERROR_STATUS = 500
const JSON_HEADERS = { 'Content-Type': 'application/json' }

export function createSuccessResponse<T>(
  data: T,
  options?: SuccessResponseOptions
): NextResponse<ApiSuccessResponse<T>> {
  const response: ApiSuccessResponse<T> = {
    success: true,
    data,
    ...(options?.message && { message: options.message }),
    ...(options?.meta && { meta: options.meta }),
  }

  return NextResponse.json(response, {
    status: options?.status || DEFAULT_SUCCESS_STATUS,
    headers: JSON_HEADERS,
  })
}

export function createErrorResponse(
  error: string,
  options?: ErrorResponseOptions
): NextResponse<ApiErrorResponse> {
  const response: ApiErrorResponse = {
    success: false,
    error,
    ...(options?.message && { message: options.message }),
    ...(options?.code && { code: options.code }),
    ...(options?.details && { details: options.details }),
  }

  return NextResponse.json(response, {
    status: options?.status || DEFAULT_ERROR_STATUS,
    headers: JSON_HEADERS,
  })
}

export const ApiErrors = {
  unauthorized: (message = 'Authentication required') =>
    createErrorResponse(message, {
      code: ErrorCodes.AUTH_REQUIRED,
      status: 401,
    }),

  forbidden: (message = 'Access denied') =>
    createErrorResponse(message, {
      code: ErrorCodes.FORBIDDEN,
      status: 403,
    }),

  notFound: (resource = 'Resource') =>
    createErrorResponse(`${resource} not found`, {
      code: ErrorCodes.NOT_FOUND,
      status: 404,
    }),

  badRequest: (message: string, details?: Record<string, unknown>) =>
    createErrorResponse(message, {
      code: ErrorCodes.VALIDATION_ERROR,
      status: 400,
      details,
    }),

  conflict: (message: string) =>
    createErrorResponse(message, {
      code: ErrorCodes.CONFLICT,
      status: 409,
    }),

  internalError: (message = 'Internal server error') =>
    createErrorResponse(message, {
      code: ErrorCodes.INTERNAL_ERROR,
      status: 500,
    }),

  serviceUnavailable: (message = 'Service temporarily unavailable') =>
    createErrorResponse(message, {
      code: ErrorCodes.SERVICE_UNAVAILABLE,
      status: 503,
    }),

  rateLimited: (message = 'Too many requests') =>
    createErrorResponse(message, {
      code: ErrorCodes.RATE_LIMITED,
      status: 429,
    }),

  sessionExpired: () =>
    createErrorResponse('Session expired', {
      message: 'Your session has expired. Please login again.',
      code: ErrorCodes.SESSION_EXPIRED,
      status: 401,
    }),

  accountSuspended: () =>
    createErrorResponse('Account suspended', {
      message: 'Your account has been suspended. Please contact support.',
      code: ErrorCodes.ACCOUNT_SUSPENDED,
      status: 403,
    }),

  subscriptionRequired: (feature = 'this feature') =>
    createErrorResponse(`Subscription required for ${feature}`, {
      code: ErrorCodes.SUBSCRIPTION_REQUIRED,
      status: 402,
    }),

  insufficientBalance: (required?: number) =>
    createErrorResponse('Insufficient balance', {
      code: ErrorCodes.INSUFFICIENT_BALANCE,
      status: 402,
      details: required ? { required } : undefined,
    }),

  outOfStock: (product?: string) =>
    createErrorResponse(product ? `${product} is out of stock` : 'Product out of stock', {
      code: ErrorCodes.OUT_OF_STOCK,
      status: 400,
    }),
}

function asErrorResponse<T>(response: NextResponse<ApiErrorResponse>): NextResponse<T | ApiErrorResponse> {
  return response as NextResponse<T | ApiErrorResponse>
}

export async function withErrorHandler<T>(
  handler: () => Promise<NextResponse<T>>
): Promise<NextResponse<T | ApiErrorResponse>> {
  try {
    return await handler()
  } catch (error) {
    logger.error('API Error:', error)

    if (error instanceof Error) {
      if (error.message === 'Unauthorized') {
        return asErrorResponse<T>(ApiErrors.unauthorized())
      }

      if (error.message.includes('not found')) {
        return asErrorResponse<T>(ApiErrors.notFound())
      }

      return asErrorResponse<T>(
        createErrorResponse(error.message, {
          code: ErrorCodes.INTERNAL_ERROR,
          status: 500,
        })
      )
    }

    return asErrorResponse<T>(ApiErrors.internalError())
  }
}

export async function parseRequestBody<T>(
  request: Request,
  requiredFields?: (keyof T)[]
): Promise<{ data: T | null; error: NextResponse<ApiErrorResponse> | null }> {
  try {
    const body = await request.json()

    if (requiredFields) {
      const missingFields = requiredFields.filter(
        (field) => body[field] === undefined || body[field] === null
      )

      if (missingFields.length > 0) {
        return {
          data: null,
          error: createErrorResponse(
            `Missing required fields: ${missingFields.join(', ')}`,
            {
              code: ErrorCodes.MISSING_REQUIRED_FIELD,
              status: 400,
              details: { missingFields },
            }
          ),
        }
      }
    }

    return { data: body as T, error: null }
  } catch {
    return {
      data: null,
      error: createErrorResponse('Invalid JSON body', {
        code: ErrorCodes.INVALID_INPUT,
        status: 400,
      }),
    }
  }
}
