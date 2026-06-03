'use client'

import { useInfiniteQuery, useQuery } from '@tanstack/react-query'

const PRODUCTS_ENDPOINT = '/api/stores/products'
const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 12
const DEFAULT_SORT = 'sold'
const DEFAULT_CATEGORY = ''
const DEFAULT_SEARCH = ''
const STALE_TIME_MS = 60 * 1000
const GC_TIME_MS = 5 * 60 * 1000
const FETCH_PRODUCTS_ERROR = 'Failed to fetch products'

interface ProductData {
  id: string
  name: string
  description: string
  price: number
  image_url: string
  category: string
  sold_count: number
  product_type: string
  created_at: string
  store: {
    id: string
    name: string
    logo_url: string
    slug: string
  }
}

interface Category {
  name: string
  count: number
}

interface PaginationData {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

interface ProductsResponse {
  success: boolean
  data: ProductData[]
  categories: Category[]
  pagination: PaginationData
}

interface UseProductsParams {
  page?: number
  limit?: number
  category?: string
  sort?: string
  search?: string
}

type UseInfiniteProductsParams = Omit<UseProductsParams, 'page'>

interface ProductsQueryParams {
  page: number
  limit: number
  category: string
  sort: string
  search: string
}

interface ErrorResponse {
  error?: string
}

function createProductsQueryParams(input: UseProductsParams = {}): ProductsQueryParams {
  return {
    page: input.page ?? DEFAULT_PAGE,
    limit: input.limit ?? DEFAULT_LIMIT,
    category: input.category ?? DEFAULT_CATEGORY,
    sort: input.sort ?? DEFAULT_SORT,
    search: input.search ?? DEFAULT_SEARCH
  }
}

function buildProductsQuery(params: ProductsQueryParams): URLSearchParams {
  const query = new URLSearchParams({
    page: String(params.page),
    limit: String(params.limit),
    sort: params.sort
  })

  if (params.category) {
    query.set('category', params.category)
  }

  if (params.search) {
    query.set('search', params.search)
  }

  return query
}

async function fetchProducts(params: ProductsQueryParams): Promise<ProductsResponse> {
  const query = buildProductsQuery(params)
  const response = await fetch(`${PRODUCTS_ENDPOINT}?${query.toString()}`)
  const result = (await response.json()) as ProductsResponse & ErrorResponse

  if (!response.ok) {
    throw new Error(result.error || FETCH_PRODUCTS_ERROR)
  }

  return result
}

export function useProducts(input: UseProductsParams = {}) {
  const params = createProductsQueryParams(input)

  return useQuery<ProductsResponse>({
    queryKey: ['products', params.page, params.limit, params.category, params.sort, params.search],
    queryFn: () => fetchProducts(params),
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS
  })
}

export function useInfiniteProducts(input: UseInfiniteProductsParams = {}) {
  const params = createProductsQueryParams({
    ...input,
    page: DEFAULT_PAGE
  })

  return useInfiniteQuery<ProductsResponse, Error>({
    queryKey: ['products-infinite', params.limit, params.category, params.sort, params.search],
    queryFn: ({ pageParam }) =>
      fetchProducts({
        ...params,
        page: pageParam as number
      }),
    getNextPageParam: (lastPage) => {
      return lastPage.pagination.hasNext ? lastPage.pagination.page + 1 : undefined
    },
    initialPageParam: DEFAULT_PAGE,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS
  })
}
