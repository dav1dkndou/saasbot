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

const EXPORT_LIMIT = 10000
const EXPORT_CACHE_TTL_MS = 30000
const MAX_EXPORT_CACHE_ENTRIES = 50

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

type CsvTransactionItem = {
  id: string
  order_id: string
  customer_name: string
  customer_telegram: string
  user_email: string
  store_name: string
  total_amount: string
  status: 'pending' | 'completed' | 'cancelled' | 'failed'
  payment_method: string
  created_at: string
  updated_at: string
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const exportCache = new Map<string, CacheEntry<string>>()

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

function getMetadataString(metadata: Record<string, unknown> | null, key: string): string {
  const value = metadata?.[key]
  return value == null ? '' : String(value)
}

function buildCacheKey(payload: Record<string, string | null | undefined>): string {
  return JSON.stringify(payload)
}

function getCachedCsv(cacheKey: string): string | null {
  const now = Date.now()
  const entry = exportCache.get(cacheKey)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    exportCache.delete(cacheKey)
    return null
  }
  return entry.value
}

function setCachedCsv(cacheKey: string, value: string): void {
  const now = Date.now()
  exportCache.set(cacheKey, { value, expiresAt: now + EXPORT_CACHE_TTL_MS })

  if (exportCache.size <= MAX_EXPORT_CACHE_ENTRIES) return

  for (const [key, entry] of exportCache) {
    if (entry.expiresAt <= now) {
      exportCache.delete(key)
    }
    if (exportCache.size <= MAX_EXPORT_CACHE_ENTRIES) {
      break
    }
  }

  if (exportCache.size <= MAX_EXPORT_CACHE_ENTRIES) return

  const oldestKey = exportCache.keys().next().value
  if (typeof oldestKey === 'string') {
    exportCache.delete(oldestKey)
  }
}

function escapeCSVField(field: unknown): string {
  const str = String(field ?? '')
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return `"${str}"`
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request)
    const { searchParams } = new URL(request.url)

    const status = (searchParams.get('status') || 'all').toLowerCase()
    const search = (searchParams.get('search') || '').trim()
    const paymentMethod = (searchParams.get('payment_method') || 'all').trim()
    const dateRange = (searchParams.get('date_range') || '30d').trim()
    const dateFrom = getDateFromRange(dateRange)

    const cacheKey = buildCacheKey({
      status,
      search,
      paymentMethod,
      dateRange,
      dateFrom
    })

    const cachedCsv = getCachedCsv(cacheKey)
    if (cachedCsv) {
      const filename = `super-admin-transactions-${new Date().toISOString().split('T')[0]}.csv`
      return new NextResponse(cachedCsv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv;charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0'
        }
      })
    }

    const baseFilters = {
      search: search || undefined,
      dateFrom,
      paymentMethod: paymentMethod !== 'all' ? paymentMethod : undefined,
      statusFilter: status !== 'all' ? status : undefined
    }

    const exportQuery = applyBaseFilters(
      supabase
        .from('orders')
        .select('id, telegram_user_id, user_name, total_amount, payment_status, status, payment_method, created_at, updated_at, notes, metadata')
        .order('created_at', { ascending: false })
        .limit(EXPORT_LIMIT),
      baseFilters
    )

    const { data: rows, error } = await exportQuery

    if (error) throw error

    const transactions: CsvTransactionItem[] = ((rows || []) as OrderRow[]).map((order) => ({
      id: order.id,
      order_id: order.id,
      customer_name: getMetadataString(order.metadata, 'customer_name') || order.user_name || 'Unknown',
      customer_telegram: getMetadataString(order.metadata, 'telegram_id'),
      total_amount: String(Number(order.total_amount || 0)),
      status: normalizeTransactionStatus(order.payment_status, order.status),
      payment_method: order.payment_method || 'N/A',
      created_at: order.created_at,
      updated_at: order.updated_at,
      store_name: '-',
      user_email: getMetadataString(order.metadata, 'customer_email') || order.user_name || ''
    }))

    const csvHeaders = [
      'Transaction ID',
      'Order ID',
      'Customer Name',
      'Customer Telegram',
      'User Email',
      'Store Name',
      'Total Amount',
      'Status',
      'Payment Method',
      'Created At',
      'Updated At'
    ]

    const csvRows = transactions.map(t => [
      t.id,
      t.order_id,
      t.customer_name,
      t.customer_telegram,
      t.user_email,
      t.store_name,
      t.total_amount,
      t.status,
      t.payment_method,
      t.created_at,
      t.updated_at
    ])

    const csvContent = [
      csvHeaders.map(escapeCSVField).join(','),
      ...csvRows.map(row => row.map(escapeCSVField).join(','))
    ].join('\n')

    setCachedCsv(cacheKey, csvContent)

    const filename = `super-admin-transactions-${new Date().toISOString().split('T')[0]}.csv`

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv;charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
        Expires: '0'
      }
    })
  } catch (_error) {
    if (_error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }
    console.error('Export error:', _error)
    return NextResponse.json(
      { success: false, error: 'Failed to export transactions' },
      { status: 500 }
    )
  }
}
