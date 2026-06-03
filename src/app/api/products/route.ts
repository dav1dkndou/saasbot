import { NextRequest } from 'next/server';
import { productsService } from '@/services/products';
import {
  withErrorHandler,
  paginatedResponse,
  getPaginationParams,
  parseQueryParams,
  parseBody,
  validateRequired,
} from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ProductsResponse = {
  data: unknown[];
  total: number;
  limit: number;
  offset: number;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const CACHE_TTL_MS = 20_000;
const cache = new Map<string, CacheEntry<ProductsResponse>>();
const inFlight = new Map<string, Promise<ProductsResponse>>();

const getCached = (key: string): ProductsResponse | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = (key: string, data: ProductsResponse): void => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
};

const buildCacheKey = (botToken: string, status: string, limit: number, offset: number): string => {
  return `products:${botToken}:${status}:${limit}:${offset}`;
};

const loadProducts = async (
  botToken: string,
  status: string,
  limit: number,
  offset: number,
  forceRefresh = false,
): Promise<ProductsResponse> => {
  const key = buildCacheKey(botToken, status, limit, offset);

  if (!forceRefresh) {
    const cached = getCached(key);
    if (cached) {
      return cached;
    }
  }

  const existing = inFlight.get(key);
  if (existing) {
    return existing;
  }

  const pending = productsService
    .getProductsByBotToken(
      botToken,
      {
        limit,
        offset,
        page: 1,
      },
      { status },
    )
    .then(result => {
      const payload: ProductsResponse = {
        data: result.data,
        total: result.total,
        limit: result.limit,
        offset: result.offset,
      };

      setCached(key, payload);
      return payload;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, pending);
  return pending;
};

const toNumber = (value: unknown, fallback: number): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url);
  validateRequired(params, ['bot_token']);

  const pagination = getPaginationParams(request);
  const status = params.status || 'active';
  const forceRefresh = params.refresh === 'true';

  const result = await loadProducts(
    params.bot_token,
    status,
    toNumber(pagination.limit, 10),
    toNumber(pagination.offset, 0),
    forceRefresh,
  );

  return paginatedResponse(result.data, {
    total: result.total,
    limit: result.limit,
    offset: result.offset,
  });
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{
    bot_token: string;
    limit?: number;
    offset?: number;
    status?: string;
    refresh?: boolean;
  }>(request);

  validateRequired(body, ['bot_token']);

  const limit = toNumber(body.limit, 10);
  const offset = toNumber(body.offset, 0);
  const status = body.status || 'active';
  const forceRefresh = body.refresh === true;

  const result = await loadProducts(body.bot_token, status, limit, offset, forceRefresh);

  return paginatedResponse(result.data, {
    total: result.total,
    limit: result.limit,
    offset: result.offset,
  });
});
