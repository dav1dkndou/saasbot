import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'
import { isPaymentCompleted } from '@/lib/constants'

export const dynamic = 'force-dynamic'

type OrderRow = {
  id: string
  telegram_user_id: string | null
  user_name: string | null
  total_amount: number | null
  payment_status: string | null
  status: string | null
  payment_method: string | null
  created_at: string
  updated_at: string
  notes: string | null
  metadata: Record<string, unknown> | null
}

const SUMMARY_SAMPLE_LIMIT = 3000
const LIST_CACHE_TTL_MS = 15000
const MAX_LIST_CACHE_ENTRIES = 100

type FilterOptions = {
  search?: string
  dateFrom?: string | null
  paymentMethod?: string
  statusFilter?: string
}

type QueryLike = {
  gte: (column: string, value: string) => QueryLike
  or: (filters: string) => QueryLike
  ilike: (column: string, pattern: string) => QueryLike
  not: (column: string, operator: string, value: string) => QueryLike
}

type TransactionItem = {
  id: string
  order_id: string
  telegram_user_id: string
  customer_name: string
  customer_telegram: string
  total_amount: number
  status: 'pending' | 'completed' | 'cancelled' | 'failed'
  payment_method: string
  created_at: string
  updated_at: string
  notes?: string
  store_name: string
  user_email: string
  user_full_name: string
}

type TransactionsResponseData = {
  transactions: TransactionItem[]
  pagination: {
    page: number
    limit: number
    total_items: number
    total_pages: number
    has_next: boolean
    has_prev: boolean
  }
  summary: {
    total_revenue: number
    total_transactions: number
    completed_transactions: number
    pending_transactions: number
    sampled: boolean
    sample_size: number
  }
  facets: {
    statuses: Array<'pending' | 'completed' | 'cancelled' | 'failed'>
    payment_methods: string[]
  }
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const listCache = new Map<string, CacheEntry<TransactionsResponseData>>()
const inflightListRequests = new Map<string, Promise<TransactionsResponseData>>()

function parseNumberParam(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}

function getMetadataString(metadata: Record<string, unknown> | null, key: string): string {
  const value = metadata?.[key]
  return value == null ? '' : String(value)
}

function buildCacheKey(payload: Record<string, string | number | null | undefined>): string {
  return JSON.stringify(payload)
}

function getCachedList(cacheKey: string): TransactionsResponseData | null {
  const now = Date.now()
  const entry = listCache.get(cacheKey)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    listCache.delete(cacheKey)
    return null
  }
  return entry.value
}

function setCachedList(cacheKey: string, value: TransactionsResponseData): void {
  const now = Date.now()
  listCache.set(cacheKey, { value, expiresAt: now + LIST_CACHE_TTL_MS })

  if (listCache.size <= MAX_LIST_CACHE_ENTRIES) return

  for (const [key, entry] of listCache) {
    if (entry.expiresAt <= now) {
      listCache.delete(key)
    }
    if (listCache.size <= MAX_LIST_CACHE_ENTRIES) {
      break
    }
  }

  if (listCache.size <= MAX_LIST_CACHE_ENTRIES) return

  const oldestKey = listCache.keys().next().value
  if (typeof oldestKey === 'string') {
    listCache.delete(oldestKey)
  }
}

function getInFlightList(cacheKey: string): Promise<TransactionsResponseData> | null {
  return inflightListRequests.get(cacheKey) || null
}

function setInFlightList(cacheKey: string, requestPromise: Promise<TransactionsResponseData>): void {
  inflightListRequests.set(cacheKey, requestPromise)
}

function clearInFlightList(cacheKey: string): void {
  inflightListRequests.delete(cacheKey)
}

function getDateFromRange(dateRange: string | null): string | null {
  const now = new Date()
  switch (dateRange) {
    case 'today': {
      const date = new Date(now)
      date.setHours(0, 0, 0, 0)
      return date.toISOString()
    }
    case '7d':
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()
    case '30d':
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()
    case '90d':
      return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString()
    default:
      return null
  }
}

function normalizeTransactionStatus(paymentStatusRaw: string | null, orderStatusRaw: string | null): 'pending' | 'completed' | 'cancelled' | 'failed' {
  const paymentStatus = String(paymentStatusRaw || '').toLowerCase()
  const orderStatus = String(orderStatusRaw || '').toLowerCase()

  if (isPaymentCompleted(paymentStatus) || ['delivered', 'completed'].includes(orderStatus)) {
    return 'completed'
  }

  if (paymentStatus === 'failed' || orderStatus === 'failed') {
    return 'failed'
  }

  if (paymentStatus === 'cancelled' || orderStatus === 'cancelled') {
    return 'cancelled'
  }

  return 'pending'
}

function applyBaseFilters<T extends QueryLike>(query: T, options: FilterOptions): T {
  let nextQuery: QueryLike = query

  if (options.dateFrom) {
    nextQuery = nextQuery.gte('created_at', options.dateFrom)
  }

  if (options.search) {
    const safeSearch = options.search.replace(/[%(),]/g, ' ')
    nextQuery = nextQuery.or(
      `user_name.ilike.%${safeSearch}%,metadata->>customer_name.ilike.%${safeSearch}%,metadata->>customer_email.ilike.%${safeSearch}%`
    )
  }

  if (options.paymentMethod) {
    nextQuery = nextQuery.ilike('payment_method', options.paymentMethod)
  }

  switch (options.statusFilter) {
    case 'completed':
      nextQuery = nextQuery.or('payment_status.in.(paid,completed,success,processed,berhasil),status.in.(delivered,completed)')
      break
    case 'failed':
      nextQuery = nextQuery.or('payment_status.eq.failed,status.eq.failed')
      break
    case 'cancelled':
      nextQuery = nextQuery.or('payment_status.eq.cancelled,status.eq.cancelled')
      break
    case 'pending':
      nextQuery = nextQuery.not('payment_status', 'in', '(paid,completed,success,processed,berhasil,failed,cancelled)').not('status', 'in', '(delivered,completed,failed,cancelled)')
      break
  }

  return nextQuery as T
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request)
    const { searchParams } = new URL(request.url)

    const page = parseNumberParam(searchParams.get('page'), 1, 1, 100000)
    const limit = parseNumberParam(searchParams.get('limit'), 25, 10, 100)
    const status = (searchParams.get('status') || 'all').toLowerCase()
    const search = (searchParams.get('search') || '').trim()
    const paymentMethod = (searchParams.get('payment_method') || 'all').trim()
    const dateRange = (searchParams.get('date_range') || '30d').trim()
    const dateFrom = getDateFromRange(dateRange)
    const rangeFrom = (page - 1) * limit
    const rangeTo = rangeFrom + limit - 1

    const baseFilters = {
      search: search || undefined,
      dateFrom,
      paymentMethod: paymentMethod !== 'all' ? paymentMethod : undefined,
      statusFilter: status !== 'all' ? status : undefined
    }

    const cacheKey = buildCacheKey({
      page,
      limit,
      status,
      search,
      paymentMethod,
      dateRange,
      dateFrom
    })

    const cached = getCachedList(cacheKey)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    const inFlight = getInFlightList(cacheKey)
    if (inFlight) {
      const responseData = await inFlight
      return NextResponse.json({ success: true, data: responseData })
    }

    const inFlightRequest = (async (): Promise<TransactionsResponseData> => {
      const listQuery = applyBaseFilters(
        supabase
          .from('orders')
          .select('id, telegram_user_id, user_name, total_amount, payment_status, status, payment_method, created_at, updated_at, notes, metadata'),
        baseFilters
      )

      const countQuery = applyBaseFilters(
        supabase.from('orders').select('id', { count: 'exact', head: true }),
        baseFilters
      )

      const summaryQuery = applyBaseFilters(
        supabase
          .from('orders')
          .select('payment_status, status, total_amount, payment_method')
          .order('created_at', { ascending: false })
          .limit(SUMMARY_SAMPLE_LIMIT),
        baseFilters
      )

      const [{ data: rows, error: listError }, { count, error: countError }, { data: summaryRows, error: summaryError }] = await Promise.all([
        listQuery.order('created_at', { ascending: false }).range(rangeFrom, rangeTo),
        countQuery,
        summaryQuery
      ])

      if (listError) throw listError
      if (countError) throw countError
      if (summaryError) throw summaryError

      const transactions: TransactionItem[] = ((rows || []) as OrderRow[]).map((order) => ({
        id: order.id,
        order_id: order.id,
        telegram_user_id: order.telegram_user_id || '',
        customer_name: getMetadataString(order.metadata, 'customer_name') || order.user_name || 'Unknown',
        customer_telegram: getMetadataString(order.metadata, 'telegram_id'),
        total_amount: Number(order.total_amount || 0),
        status: normalizeTransactionStatus(order.payment_status, order.status),
        payment_method: order.payment_method || 'N/A',
        created_at: order.created_at,
        updated_at: order.updated_at,
        notes: order.notes || undefined,
        store_name: '-',
        user_email: getMetadataString(order.metadata, 'customer_email') || order.user_name || '',
        user_full_name: getMetadataString(order.metadata, 'customer_name'),
      }))

      const sampleRows = (summaryRows || []) as Array<{
        payment_status: string | null
        status: string | null
        total_amount: number | null
        payment_method: string | null
      }>

      let completedCount = 0
      let pendingCount = 0
      let totalRevenue = 0
      const paymentMethodSet = new Set<string>()
      const statusSet = new Set<TransactionItem['status']>()

      for (const row of sampleRows) {
        const normalizedStatus = normalizeTransactionStatus(row.payment_status, row.status)
        statusSet.add(normalizedStatus)
        if (row.payment_method) {
          paymentMethodSet.add(String(row.payment_method))
        }

        if (normalizedStatus === 'completed') {
          completedCount += 1
          totalRevenue += Number(row.total_amount || 0)
        } else if (normalizedStatus === 'pending') {
          pendingCount += 1
        }
      }

      const totalItems = count || 0
      const totalPages = Math.max(1, Math.ceil(totalItems / limit))

      const responseData: TransactionsResponseData = {
        transactions,
        pagination: {
          page,
          limit,
          total_items: totalItems,
          total_pages: totalPages,
          has_next: page < totalPages,
          has_prev: page > 1
        },
        summary: {
          total_revenue: totalRevenue,
          total_transactions: totalItems,
          completed_transactions: completedCount,
          pending_transactions: pendingCount,
          sampled: totalItems > SUMMARY_SAMPLE_LIMIT,
          sample_size: sampleRows.length
        },
        facets: {
          statuses: Array.from(statusSet).sort(),
          payment_methods: Array.from(paymentMethodSet).sort()
        }
      }

      setCachedList(cacheKey, responseData)
      return responseData
    })()

    setInFlightList(cacheKey, inFlightRequest)
    const responseData = await inFlightRequest.finally(() => clearInFlightList(cacheKey))

    return NextResponse.json({
      success: true,
      data: responseData
    })
  } catch (_error) {
    if (_error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    console.error('[super-admin/transactions] failed:', _error)

    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
