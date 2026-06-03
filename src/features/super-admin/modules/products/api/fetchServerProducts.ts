import { createServiceRoleSupabase } from '@/lib/supabase'

const PRODUCT_SELECT_FIELDS = 'id,name,category,price,stock,product_type,available_accounts,status,created_at'
const DEFAULT_PAGE = 1
const DEFAULT_SIZE = 25
const MIN_SIZE = 1
const PRODUCTS_CACHE_TTL_MS = 60 * 1000

type SortDirection = 'asc' | 'desc'
type StockFilter = 'low' | 'out'

export interface ProductsFilter {
  category?: string
  type?: string
  stock?: string
  page?: number
  size?: number
  sort?: string
  dir?: 'asc' | 'desc'
}

export interface Product {
  id: string
  name: string
  category: string
  price: number
  stock: number
  product_type: string
  available_accounts: number
  status: string
  created_at: string
}

export interface ProductsData {
  products: Product[]
  total: number
  page: number
  size: number
}

type ProductsCacheEntry = {
  data: ProductsData
  expiresAt: number
}

const productsCache = new Map<string, ProductsCacheEntry>()
const pendingProductsRequests = new Map<string, Promise<ProductsData>>()

type NormalizedProductsFilter = {
  category?: string
  type?: string
  stock?: StockFilter
  page: number
  size: number
  sort?: string
  dir: SortDirection
}

function normalizeTextFilter(value?: string): string | undefined {
  if (!value) {
    return undefined
  }

  const normalized = value.trim()
  if (!normalized || normalized === 'all') {
    return undefined
  }

  return normalized
}

function normalizeStockFilter(value?: string): StockFilter | undefined {
  if (value === 'low' || value === 'out') {
    return value
  }

  return undefined
}

function normalizePaginationValue(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback
  }

  return Math.max(MIN_SIZE, Math.floor(value))
}

function normalizeProductsFilter(filter: ProductsFilter): NormalizedProductsFilter {
  return {
    category: normalizeTextFilter(filter.category),
    type: normalizeTextFilter(filter.type),
    stock: normalizeStockFilter(filter.stock),
    page: normalizePaginationValue(filter.page, DEFAULT_PAGE),
    size: normalizePaginationValue(filter.size, DEFAULT_SIZE),
    sort: normalizeTextFilter(filter.sort),
    dir: filter.dir === 'desc' ? 'desc' : 'asc'
  }
}

function createProductsCacheKey(filter: NormalizedProductsFilter) {
  return JSON.stringify(filter)
}

export async function fetchServerProducts(filter: ProductsFilter = {}): Promise<ProductsData> {
  const normalizedFilter = normalizeProductsFilter(filter)
  const cacheKey = createProductsCacheKey(normalizedFilter)
  const now = Date.now()

  const cached = productsCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.data
  }

  const pending = pendingProductsRequests.get(cacheKey)
  if (pending) {
    return pending
  }

  const request = (async (): Promise<ProductsData> => {
    const supabase = createServiceRoleSupabase()

    let dataQuery = supabase.from('products').select(PRODUCT_SELECT_FIELDS)

    if (normalizedFilter.category) {
      dataQuery = dataQuery.eq('category', normalizedFilter.category)
    }

    if (normalizedFilter.type) {
      dataQuery = dataQuery.eq('product_type', normalizedFilter.type)
    }

    if (normalizedFilter.stock === 'low') {
      dataQuery = dataQuery.or('and(product_type.eq.physical,stock.lt.10),and(product_type.eq.digital,available_accounts.lt.5)')
    }

    if (normalizedFilter.stock === 'out') {
      dataQuery = dataQuery.or('and(product_type.eq.physical,stock.eq.0),and(product_type.eq.digital,available_accounts.eq.0)')
    }

    if (normalizedFilter.sort) {
      dataQuery = dataQuery.order(normalizedFilter.sort, { ascending: normalizedFilter.dir === 'asc' })
    }

    const page = normalizedFilter.page
    const size = normalizedFilter.size
    const fromIdx = (page - 1) * size
    const toIdx = fromIdx + size - 1

    const { data, error: dataError } = await dataQuery.range(fromIdx, toIdx)
    if (dataError) {
      throw new Error(dataError.message)
    }

    let countQuery = supabase.from('products').select('id', { count: 'exact', head: true })

    if (normalizedFilter.category) {
      countQuery = countQuery.eq('category', normalizedFilter.category)
    }

    if (normalizedFilter.type) {
      countQuery = countQuery.eq('product_type', normalizedFilter.type)
    }

    if (normalizedFilter.stock === 'low') {
      countQuery = countQuery.or('and(product_type.eq.physical,stock.lt.10),and(product_type.eq.digital,available_accounts.lt.5)')
    }

    if (normalizedFilter.stock === 'out') {
      countQuery = countQuery.or('and(product_type.eq.physical,stock.eq.0),and(product_type.eq.digital,available_accounts.eq.0)')
    }

    const { count, error: countError } = await countQuery
    if (countError) {
      throw new Error(countError.message)
    }

    const resolvedData: ProductsData = {
      products: data ?? [],
      total: count ?? 0,
      page,
      size
    }

    productsCache.set(cacheKey, {
      data: resolvedData,
      expiresAt: Date.now() + PRODUCTS_CACHE_TTL_MS,
    })

    return resolvedData
  })()

  pendingProductsRequests.set(cacheKey, request)

  try {
    return await request
  } finally {
    pendingProductsRequests.delete(cacheKey)
  }
}
