import { NextResponse } from 'next/server'

type JsonRecord = Record<string, unknown>

export interface PaginationMeta {
    total: number
    limit: number
    offset: number
    hasMore: boolean
}

export interface ResponseMeta {
    pagination?: PaginationMeta
    timestamp?: string
    requestId?: string
}

export interface ApiResponse<T = unknown> {
    success: boolean
    data?: T
    error?: string
    code?: string
    meta?: ResponseMeta
}

export interface ErrorResponsePayload {
    success: false
    error: string
    code?: string
}

export interface PaginationInput {
    total: number
    limit: number
    offset: number
}

const DEFAULT_ERROR_STATUS = 500
const DEFAULT_PAGINATION_KEY = 'items'

const isObjectPayload = (value: unknown): value is JsonRecord => {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const createPaginationMeta = (pagination: PaginationInput): PaginationMeta => {
    return {
        total: pagination.total,
        limit: pagination.limit,
        offset: pagination.offset,
        hasMore: pagination.offset + pagination.limit < pagination.total,
    }
}

export function successResponse<T>(data: T): NextResponse {
    if (isObjectPayload(data)) {
        return NextResponse.json({
            success: true,
            ...data,
        })
    }

    return NextResponse.json({
        success: true,
        data,
    })
}

export function errorResponse(
    message: string,
    status: number = DEFAULT_ERROR_STATUS,
    code?: string,
): NextResponse {
    const response: ErrorResponsePayload = {
        success: false,
        error: message,
    }

    if (code) {
        response.code = code
    }

    return NextResponse.json(response, { status })
}

export function paginatedResponse<T>(
    data: T[],
    pagination: PaginationInput,
    key: string = DEFAULT_PAGINATION_KEY,
): NextResponse {
    return NextResponse.json({
        success: true,
        [key]: data,
        pagination: createPaginationMeta(pagination),
    })
}

export const HttpStatus = {
    OK: 200,
    CREATED: 201,
    NO_CONTENT: 204,
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    UNPROCESSABLE_ENTITY: 422,
    TOO_MANY_REQUESTS: 429,
    INTERNAL_SERVER_ERROR: 500,
    SERVICE_UNAVAILABLE: 503,
} as const
