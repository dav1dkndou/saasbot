import { NextRequest, NextResponse } from 'next/server';
import { errorResponse, HttpStatus } from './response';

type RouteContext = unknown;
export type RouteHandler<TContext = RouteContext> = (
    request: NextRequest,
    context: TContext,
) => Promise<NextResponse>;

export type RouteHandlerWithoutContext = (request: NextRequest) => Promise<NextResponse>;

type Wrapper<TContext = RouteContext> = (handler: RouteHandler<TContext>) => RouteHandler<TContext>;

type ErrorCode = string;

type EnhancedError = Error & {
    status?: number;
    code?: ErrorCode;
};

type SupabaseLikeError = {
    code: ErrorCode;
    message?: string;
};

const DEFAULT_INTERNAL_MESSAGE = 'Internal server error';
const DEFAULT_DATABASE_MESSAGE = 'Database error';

const SUPABASE_CODE_MAP: Record<ErrorCode, { message: string; status: number; code: string }> = {
    PGRST116: {
        message: 'Resource not found',
        status: HttpStatus.NOT_FOUND,
        code: 'NOT_FOUND',
    },
    '23505': {
        message: 'Resource already exists',
        status: HttpStatus.CONFLICT,
        code: 'DUPLICATE',
    },
};

export class ApiError extends Error {
    constructor(
        message: string,
        public statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR,
        public code?: string,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

export class ValidationError extends ApiError {
    constructor(message: string, code = 'VALIDATION_ERROR') {
        super(message, HttpStatus.BAD_REQUEST, code);
        this.name = 'ValidationError';
    }
}

export class AuthenticationError extends ApiError {
    constructor(message = 'Unauthorized') {
        super(message, HttpStatus.UNAUTHORIZED, 'AUTHENTICATION_ERROR');
        this.name = 'AuthenticationError';
    }
}

export class AuthorizationError extends ApiError {
    constructor(message = 'Forbidden') {
        super(message, HttpStatus.FORBIDDEN, 'AUTHORIZATION_ERROR');
        this.name = 'AuthorizationError';
    }
}

export class NotFoundError extends ApiError {
    constructor(resource = 'Resource') {
        super(`${resource} not found`, HttpStatus.NOT_FOUND, 'NOT_FOUND');
        this.name = 'NotFoundError';
    }
}

export class ConflictError extends ApiError {
    constructor(message: string) {
        super(message, HttpStatus.CONFLICT, 'CONFLICT');
        this.name = 'ConflictError';
    }
}

export class DatabaseError extends ApiError {
    constructor(message = DEFAULT_DATABASE_MESSAGE) {
        super(message, HttpStatus.INTERNAL_SERVER_ERROR, 'DATABASE_ERROR');
        this.name = 'DatabaseError';
    }
}

export class RateLimitError extends ApiError {
    constructor(message = 'Too many requests') {
        super(message, HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMIT');
        this.name = 'RateLimitError';
    }
}

const toEnhancedError = (value: unknown): EnhancedError | null => {
    if (value instanceof Error) {
        return value as EnhancedError;
    }

    return null;
};

const toSupabaseLikeError = (value: unknown): SupabaseLikeError | null => {
    if (!value || typeof value !== 'object') {
        return null;
    }

    if (!('code' in value)) {
        return null;
    }

    const candidate = value as { code?: unknown; message?: unknown };

    if (typeof candidate.code !== 'string') {
        return null;
    }

    return {
        code: candidate.code,
        message: typeof candidate.message === 'string' ? candidate.message : undefined,
    };
};

const getUnknownErrorMessage = (error: unknown): string => {
    if (error instanceof Error && error.message) {
        return error.message;
    }

    if (typeof error === 'string' && error) {
        return error;
    }

    return DEFAULT_INTERNAL_MESSAGE;
};

const logApiError = (request: NextRequest, error: unknown): void => {
    const enhancedError = toEnhancedError(error);

    console.error('[API Error]', {
        url: request.url,
        method: request.method,
        error: enhancedError?.message ?? String(error),
        stack: enhancedError?.stack,
    });
};

const toErrorResponse = (error: unknown) => {
    if (error instanceof ApiError) {
        return errorResponse(error.message, error.statusCode, error.code);
    }

    const supabaseLikeError = toSupabaseLikeError(error);
    if (supabaseLikeError) {
        const mappedError = SUPABASE_CODE_MAP[supabaseLikeError.code];

        if (mappedError) {
            return errorResponse(mappedError.message, mappedError.status, mappedError.code);
        }

        return errorResponse(
            supabaseLikeError.message || DEFAULT_DATABASE_MESSAGE,
            HttpStatus.INTERNAL_SERVER_ERROR,
            supabaseLikeError.code,
        );
    }

    return errorResponse(getUnknownErrorMessage(error), HttpStatus.INTERNAL_SERVER_ERROR);
};

export function withErrorHandler(handler: RouteHandlerWithoutContext): RouteHandlerWithoutContext;
export function withErrorHandler<TContext>(handler: RouteHandler<TContext>): RouteHandler<TContext>;
export function withErrorHandler<TContext>(
    handler: RouteHandler<TContext> | RouteHandlerWithoutContext,
): RouteHandler<TContext> | RouteHandlerWithoutContext {
    const wrapped = async (request: NextRequest, context?: TContext) => {
        try {
            if (handler.length > 1) {
                return await (handler as RouteHandler<TContext>)(request, context as TContext);
            }

            return await (handler as RouteHandlerWithoutContext)(request);
        } catch (error) {
            logApiError(request, error);
            return toErrorResponse(error);
        }
    };

    return wrapped as RouteHandler<TContext> | RouteHandlerWithoutContext;
}

export function compose<TContext>(...wrappers: Wrapper<TContext>[]) {
    return (handler: RouteHandler<TContext>): RouteHandler<TContext> => {
        return wrappers.reduceRight((accumulator, wrapper) => wrapper(accumulator), handler);
    };
}
