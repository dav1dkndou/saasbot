'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { withTimeout } from '@/lib/async-timeout';
import {
  createProduct,
  deleteProduct,
  fetchCategories,
  fetchStores,
  fetchProducts,
  fetchProductStats,
  toggleProductStatus,
  updateProduct,
} from '../api/productApi';
import { productKeys, storeKeys, handleApiError } from '@/features/common';
import { emitInventorySync, invalidateInventoryQueries } from '@/features/common/api/inventory-sync';
import { useAuth } from '@/contexts/auth';
import { toast } from 'sonner';
import {
  clearProductsDashboardCacheForUser,
  getCachedCategories,
  getCachedProductList,
  getCachedProductStats,
  getCachedStores,
  setCachedCategories,
  setCachedProductList,
  setCachedProductStats,
  setCachedStores,
} from '../cache/products-dashboard-cache';
import type {
  CreateProductParams,
  Product,
  ProductFilters,
  ProductStats,
  Store,
  UpdateProductParams,
} from '../types';

type ToggleProductStatusVariables = {
  productId: string;
  currentStatus: Product['status'];
};

const THIRTY_SECONDS_IN_MS = 1000 * 30;
const ONE_MINUTE_IN_MS = 1000 * 60;
const FIVE_MINUTES_IN_MS = 1000 * 60 * 5;
const TEN_MINUTES_IN_MS = 1000 * 60 * 10;
const THIRTY_MINUTES_IN_MS = 1000 * 60 * 30;
const STORES_QUERY_TIMEOUT_MS = 12_000;
const PRODUCTS_QUERY_TIMEOUT_MS = 18_000;
const PRODUCT_STATS_QUERY_TIMEOUT_MS = 20_000;
const CATEGORIES_QUERY_TIMEOUT_MS = 12_000;
const QUERY_RETRY_ATTEMPTS = 2;
const QUERY_RETRY_BASE_DELAY_MS = 900;

const EMPTY_STORES: Store[] = [];
const EMPTY_PRODUCTS: Product[] = [];
const EMPTY_CATEGORIES: string[] = [];
const DEFAULT_PRODUCT_STATS: ProductStats = {
  activeProducts: 0,
  totalRevenue: 0,
  totalSales: 0,
};

type LoadWithResilientCacheOptions<T> = {
  getFreshCache: () => T | null;
  getAnyCache: () => T | null;
  persistCache: (value: T) => void;
  loader: () => Promise<T>;
  timeoutMs: number;
  timeoutMessage: string;
  retryAttempts?: number;
};

const wait = (delayMs: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, delayMs);
  });

function getErrorMessageValue(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return '';
}

function isRetryableQueryError(error: unknown): boolean {
  const message = getErrorMessageValue(error).toLowerCase();
  return (
    message.includes('timeout') ||
    message.includes('network') ||
    message.includes('fetch') ||
    message.includes('abort') ||
    message.includes('connection')
  );
}

async function loadWithResilientCache<T>(options: LoadWithResilientCacheOptions<T>): Promise<T> {
  const freshCache = options.getFreshCache();
  if (freshCache !== null) {
    return freshCache;
  }

  const attempts = options.retryAttempts ?? QUERY_RETRY_ATTEMPTS;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const value = await withTimeout(
        Promise.resolve(options.loader()),
        options.timeoutMs,
        options.timeoutMessage,
      );
      options.persistCache(value);
      return value;
    } catch (error) {
      lastError = error;

      if (attempt < attempts && isRetryableQueryError(error)) {
        await wait(QUERY_RETRY_BASE_DELAY_MS * attempt);
        continue;
      }

      break;
    }
  }

  const staleCache = options.getAnyCache();
  if (staleCache !== null) {
    return staleCache;
  }

  if (lastError instanceof Error) {
    throw lastError;
  }

  throw new Error(options.timeoutMessage);
}

function getErrorMessage(error: unknown): string | null {
  if (error instanceof Error) {
    return error.message;
  }

  return null;
}

function createApiErrorHandler(message: string) {
  return (error: unknown) => {
    handleApiError(error, message);
  };
}

function invalidateProductQueries(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
  return invalidateInventoryQueries(queryClient);
}

export function useStores() {
  const { user } = useAuth();
  const userId = user?.id;
  const freshCachedStores = userId ? getCachedStores(userId) : null;
  const staleCachedStores = userId ? getCachedStores(userId, { allowStale: true }) : null;

  const query = useQuery({
    queryKey: storeKeys.list(userId),
    queryFn: async () => {
      if (!userId) {
        return EMPTY_STORES;
      }

      return loadWithResilientCache<Store[]>({
        getFreshCache: () => getCachedStores(userId),
        getAnyCache: () => getCachedStores(userId, { allowStale: true }),
        persistCache: (value) => setCachedStores(userId, value),
        loader: () => fetchStores(userId),
        timeoutMs: STORES_QUERY_TIMEOUT_MS,
        timeoutMessage: 'Request stores timeout',
      });
    },
    enabled: Boolean(userId),
    staleTime: FIVE_MINUTES_IN_MS,
    gcTime: THIRTY_MINUTES_IN_MS,
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    initialData: freshCachedStores || undefined,
    placeholderData: (previousData) => previousData || staleCachedStores || undefined,
  });

  return {
    stores: query.data || EMPTY_STORES,
    loading: query.isPending && !query.data,
    error: getErrorMessage(query.error),
    refetch: query.refetch,
  };
}

export function useProducts(filters: ProductFilters) {
  const { user } = useAuth();
  const userId = user?.id;
  const freshCachedProducts = userId ? getCachedProductList(userId, filters) : null;
  const staleCachedProducts = userId ? getCachedProductList(userId, filters, { allowStale: true }) : null;

  const query = useQuery({
    queryKey: [
      ...productKeys.listFiltered({
        page: filters.page,
        limit: filters.limit,
        search: filters.search,
        category: filters.category,
        status: filters.status,
      }),
      userId,
    ],
    queryFn: async () => {
      if (!userId) {
        return {
          products: EMPTY_PRODUCTS,
          total: 0,
        };
      }

      return loadWithResilientCache({
        getFreshCache: () => getCachedProductList(userId, filters),
        getAnyCache: () => getCachedProductList(userId, filters, { allowStale: true }),
        persistCache: (value) => setCachedProductList(userId, filters, value),
        loader: () => fetchProducts(userId, filters),
        timeoutMs: PRODUCTS_QUERY_TIMEOUT_MS,
        timeoutMessage: 'Request product list timeout',
      });
    },
    enabled: Boolean(userId),
    staleTime: THIRTY_SECONDS_IN_MS,
    gcTime: FIVE_MINUTES_IN_MS,
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    initialData: freshCachedProducts || undefined,
    placeholderData: (previousData) => previousData || staleCachedProducts || undefined,
  });

  return {
    products: query.data?.products || EMPTY_PRODUCTS,
    total: query.data?.total || 0,
    loading: query.isPending && !query.data,
    isFetching: query.isFetching,
    error: getErrorMessage(query.error),
    refetch: query.refetch,
  };
}

export function useProductStats() {
  const { user } = useAuth();
  const userId = user?.id;
  const freshCachedStats = userId ? getCachedProductStats(userId) : null;
  const staleCachedStats = userId ? getCachedProductStats(userId, { allowStale: true }) : null;

  const query = useQuery({
    queryKey: productKeys.stats(userId),
    queryFn: async () => {
      if (!userId) {
        return DEFAULT_PRODUCT_STATS;
      }

      return loadWithResilientCache<ProductStats>({
        getFreshCache: () => getCachedProductStats(userId),
        getAnyCache: () => getCachedProductStats(userId, { allowStale: true }),
        persistCache: (value) => setCachedProductStats(userId, value),
        loader: () => fetchProductStats(userId),
        timeoutMs: PRODUCT_STATS_QUERY_TIMEOUT_MS,
        timeoutMessage: 'Request product stats timeout',
      });
    },
    enabled: Boolean(userId),
    staleTime: ONE_MINUTE_IN_MS,
    gcTime: THIRTY_MINUTES_IN_MS,
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    initialData: freshCachedStats || undefined,
    placeholderData: (previousData) => previousData || staleCachedStats || undefined,
  });

  return {
    stats: query.data || DEFAULT_PRODUCT_STATS,
    loading: query.isPending && !query.data,
    error: getErrorMessage(query.error),
    refetch: query.refetch,
  };
}

export function useCategories() {
  const { user } = useAuth();
  const userId = user?.id;
  const freshCachedCategories = userId ? getCachedCategories(userId) : null;
  const staleCachedCategories = userId ? getCachedCategories(userId, { allowStale: true }) : null;

  const query = useQuery({
    queryKey: productKeys.categories(userId),
    queryFn: async () => {
      if (!userId) {
        return EMPTY_CATEGORIES;
      }

      return loadWithResilientCache<string[]>({
        getFreshCache: () => getCachedCategories(userId),
        getAnyCache: () => getCachedCategories(userId, { allowStale: true }),
        persistCache: (value) => setCachedCategories(userId, value),
        loader: () => fetchCategories(userId),
        timeoutMs: CATEGORIES_QUERY_TIMEOUT_MS,
        timeoutMessage: 'Request categories timeout',
      });
    },
    enabled: Boolean(userId),
    staleTime: TEN_MINUTES_IN_MS,
    gcTime: THIRTY_MINUTES_IN_MS,
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    initialData: freshCachedCategories || undefined,
    placeholderData: (previousData) => previousData || staleCachedCategories || undefined,
  });

  return {
    categories: query.data || EMPTY_CATEGORIES,
    loading: query.isPending && !query.data,
    error: getErrorMessage(query.error),
    refetch: query.refetch,
  };
}

export function useToggleProductStatus() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: ({ productId, currentStatus }: ToggleProductStatusVariables) => toggleProductStatus(productId, currentStatus),
    onSuccess: () => {
      if (userId) {
        clearProductsDashboardCacheForUser(userId);
      }
      void invalidateProductQueries(queryClient);
      emitInventorySync('products:toggle-status');
    },
    onError: createApiErrorHandler('Gagal mengubah status produk'),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: (productId: string) => deleteProduct(productId),
    onSuccess: () => {
      if (userId) {
        clearProductsDashboardCacheForUser(userId);
      }
      void invalidateProductQueries(queryClient);
      emitInventorySync('products:delete');
      toast.success('Produk berhasil dihapus');
    },
    onError: createApiErrorHandler('Gagal menghapus produk'),
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: (params: CreateProductParams) => createProduct(params),
    onSuccess: () => {
      if (userId) {
        clearProductsDashboardCacheForUser(userId);
      }
      void invalidateProductQueries(queryClient);
      emitInventorySync('products:create');
      toast.success('Produk berhasil dibuat');
    },
    onError: createApiErrorHandler('Gagal membuat produk'),
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useMutation({
    mutationFn: (params: UpdateProductParams) => updateProduct(params),
    onSuccess: () => {
      if (userId) {
        clearProductsDashboardCacheForUser(userId);
      }
      void invalidateProductQueries(queryClient);
      emitInventorySync('products:update');
      toast.success('Produk berhasil diupdate');
    },
    onError: createApiErrorHandler('Gagal mengupdate produk'),
  });
}
