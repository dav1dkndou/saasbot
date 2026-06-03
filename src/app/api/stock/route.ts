import { NextRequest } from 'next/server'
import { createRouteHandlerSupabase, createServiceRoleSupabase } from '@/lib/supabase'
import { stockService } from '@/services/stock'
import { logActivityFromRequest, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import type { StockSortBy, SortOrder } from '@/services/stock/types'
import {
  withErrorHandler,
  successResponse,
  parseQueryParams,
  parseBody,
  AuthenticationError,
  ValidationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

type StockGetResponse = Awaited<ReturnType<typeof stockService.getStock>>

type AccountAuditRow = {
  id: string
  email: string
  products?: { name?: string | null } | Array<{ name?: string | null }> | null
  product_variants?: { name?: string | null } | Array<{ name?: string | null }> | null
}

const CACHE_TTL_MS = 20_000
const stockCache = new Map<string, CacheEntry<StockGetResponse>>()
const inFlight = new Map<string, Promise<StockGetResponse>>()

const validSortBy: StockSortBy[] = [
  'email',
  'status',
  'expired_date',
  'created_at',
  'used_at',
  'product',
  'variant',
]

const validSortOrder: SortOrder[] = ['asc', 'desc']

const getNestedName = (value: AccountAuditRow['products']): string | null => {
  if (Array.isArray(value)) {
    return value[0]?.name || null
  }
  return value?.name || null
}

const getCached = (key: string): StockGetResponse | null => {
  const entry = stockCache.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      stockCache.delete(key)
    }
    return null
  }
  return entry.data
}

const setCached = (key: string, data: StockGetResponse): void => {
  stockCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  })
}

const invalidateUserCache = (userId: string): void => {
  for (const key of stockCache.keys()) {
    if (key.startsWith(`stock:${userId}:`)) {
      stockCache.delete(key)
    }
  }
}

const withInFlight = async (key: string, loader: () => Promise<StockGetResponse>): Promise<StockGetResponse> => {
  const current = inFlight.get(key)
  if (current) {
    return current
  }

  const pending = loader().finally(() => {
    inFlight.delete(key)
  })

  inFlight.set(key, pending)
  return pending
}

const toPositiveInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value || '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const toSortBy = (value: string | undefined): StockSortBy | undefined => {
  if (value && validSortBy.includes(value as StockSortBy)) {
    return value as StockSortBy
  }
  return undefined
}

const toSortOrder = (value: string | undefined): SortOrder | undefined => {
  if (value && validSortOrder.includes(value as SortOrder)) {
    return value as SortOrder
  }
  return undefined
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createRouteHandlerSupabase()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    throw new AuthenticationError('Unauthorized')
  }

  const params = parseQueryParams(request.url)
  const skipCache = request.nextUrl.searchParams.has('_t')

  const page = toPositiveInt(params.page, 1)
  const limit = toPositiveInt(params.limit, 10)
  const sortBy = toSortBy(params.sort_by)
  const sortOrder = toSortOrder(params.sort_order)

  const cacheKey = `stock:${user.id}:${page}:${limit}:${params.store_id || ''}:${params.product_id || ''}:${params.variant_id || ''}:${params.status || ''}:${params.search || ''}:${sortBy || ''}:${sortOrder || ''}`

  if (!skipCache) {
    const cached = getCached(cacheKey)
    if (cached) {
      return successResponse(cached)
    }
  }

  const result = await withInFlight(cacheKey, async () => {
    const fresh = await stockService.getStock({
      userId: user.id,
      pagination: {
        page,
        limit,
      },
      filters: {
        storeId: params.store_id,
        productId: params.product_id,
        variantId: params.variant_id,
        status: params.status,
        search: params.search,
        sortBy,
        sortOrder,
      },
      skipCache,
    })

    if (!skipCache) {
      setCached(cacheKey, fresh)
    }

    return fresh
  })

  return successResponse(result)
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createRouteHandlerSupabase()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    throw new AuthenticationError('Unauthorized')
  }

  const body = await parseBody<{
    variant_id: string
    accounts: Array<{ email: string; password: string }>
    expired_date?: string
    note?: string
  }>(request)

  if (!body.variant_id || !body.accounts || !Array.isArray(body.accounts) || body.accounts.length === 0) {
    throw new ValidationError('variant_id and accounts array are required')
  }

  const result = await stockService.importAccounts({
    userId: user.id,
    variantId: body.variant_id,
    accounts: body.accounts,
    expiredDate: body.expired_date,
    note: body.note,
  })

  invalidateUserCache(user.id)

  await logActivityFromRequest(request, {
    user_id: user.id,
    action: ActivityTypes.STOCK_IMPORT,
    resource_type: ResourceTypes.STOCK,
    resource_id: body.variant_id,
    description: `Imported ${body.accounts.length} stock items`,
    metadata: {
      variant_id: body.variant_id,
      count: body.accounts.length,
      expired_date: body.expired_date || null,
      note: body.note || null,
    },
  })

  return successResponse(result)
})

export const DELETE = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createRouteHandlerSupabase()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    throw new AuthenticationError('Unauthorized')
  }

  const params = parseQueryParams(request.url)
  const id = params.id
  const ids = params.ids

  if (!id && !ids) {
    throw new ValidationError('id or ids parameter required')
  }

  const idsToDelete = ids ? ids.split(',') : [id as string]

  const supabaseAdmin = createServiceRoleSupabase()
  const { data: accountsToDelete } = await supabaseAdmin
    .from('product_accounts')
    .select('id, email, products:product_id(name), product_variants:variant_id(name)')
    .in('id', idsToDelete)

  const typedAccounts = (accountsToDelete || []) as AccountAuditRow[]

  const result = await stockService.deleteAccounts({
    userId: user.id,
    ids: idsToDelete,
  })

  invalidateUserCache(user.id)

  const isBulk = idsToDelete.length > 1
  const accountEmails = typedAccounts.map(a => a.email)

  await logActivityFromRequest(request, {
    user_id: user.id,
    action: isBulk ? ActivityTypes.STOCK_BULK_DELETE : ActivityTypes.STOCK_DELETE,
    resource_type: ResourceTypes.STOCK,
    resource_id: isBulk ? undefined : idsToDelete[0],
    description: isBulk
      ? `Deleted ${idsToDelete.length} stock items`
      : `Deleted stock item: ${accountEmails[0] || 'unknown'}`,
    metadata: {
      deleted_ids: idsToDelete,
      deleted_emails: accountEmails,
      accounts: typedAccounts.map(a => ({
        id: a.id,
        email: a.email,
        product: getNestedName(a.products),
        variant: getNestedName(a.product_variants),
      })),
      count: idsToDelete.length,
    },
  })

  return successResponse(result)
})
