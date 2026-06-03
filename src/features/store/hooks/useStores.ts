'use client'

import { useInfiniteQuery, useQuery } from '@tanstack/react-query'

const STORES_ENDPOINT = '/api/stores'
const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 12
const DEFAULT_SEARCH = ''
const GC_TIME_MS = 5 * 60 * 1000
const FETCH_STORES_ERROR = 'Failed to fetch stores'

interface StoreData {
  id: string
  name: string
  description: string
  logo_url: string
  created_at: string
  bot: {
    id: string
    name: string
    username: string
    slug: string
  }
  owner: {
    id: string
    name: string
  }
  stats: {
    productCount: number
    recentOrders: number
  }
}

interface PaginationData {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

interface StoresResponse {
  success: boolean
  data: StoreData[]
  pagination: PaginationData
}

interface UseStoresParams {
  page?: number
  limit?: number
  search?: string
}

type UseInfiniteStoresParams = Omit<UseStoresParams, 'page'>

interface StoresQueryParams {
  page: number
  limit: number
  search: string
}

interface ErrorResponse {
  error?: string
}

function createStoresQueryParams(input: UseStoresParams = {}): StoresQueryParams {
  return {
    page: input.page ?? DEFAULT_PAGE,
    limit: input.limit ?? DEFAULT_LIMIT,
    search: input.search ?? DEFAULT_SEARCH
  }
}

function buildStoresQuery(params: StoresQueryParams): URLSearchParams {
  const query = new URLSearchParams({
    page: String(params.page),
    limit: String(params.limit)
  })

  if (params.search) {
    query.set('search', params.search)
  }

  return query
}

async function fetchStores(params: StoresQueryParams): Promise<StoresResponse> {
  const query = buildStoresQuery(params)
  const response = await fetch(`${STORES_ENDPOINT}?${query.toString()}`)
  const result = (await response.json()) as StoresResponse & ErrorResponse

  if (!response.ok) {
    throw new Error(result.error || FETCH_STORES_ERROR)
  }

  return result
}

export function useStores(input: UseStoresParams = {}) {
  const params = createStoresQueryParams(input)

  return useQuery<StoresResponse>({
    queryKey: ['stores', params.page, params.limit, params.search],
    queryFn: () => fetchStores(params),
    gcTime: GC_TIME_MS
  })
}

export function useInfiniteStores(input: UseInfiniteStoresParams = {}) {
  const params = createStoresQueryParams({
    ...input,
    page: DEFAULT_PAGE
  })

  return useInfiniteQuery<StoresResponse, Error>({
    queryKey: ['stores-infinite', params.limit, params.search],
    queryFn: ({ pageParam }) =>
      fetchStores({
        ...params,
        page: pageParam as number
      }),
    getNextPageParam: (lastPage) => {
      return lastPage.pagination.hasNext ? lastPage.pagination.page + 1 : undefined
    },
    initialPageParam: DEFAULT_PAGE,
    gcTime: GC_TIME_MS
  })
}
