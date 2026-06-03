'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, HelpCircle, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { ResponsiveDashboardLayout } from '@/components/ResponsiveDashboardLayout'
import { ResponsiveModal } from '@/components/ResponsiveModal'
import { useAuth } from '@/contexts/auth'
import { createClientComponentSupabase } from '@/lib/supabase'
import { useWithdrawalStats } from '@/features/withdrawals/hooks/useWithdrawals'
import { useCancelTransaction, useGenerateInvoice, useRefundTransaction } from './hooks'
import { TransactionDetailModal, TransactionsFilters, TransactionsStats, TransactionsTable } from './components'
import type { DateRangeValue, Transaction, TransactionSortValue, TransactionStatusFilter } from './types'

type RawRecord = Record<string, unknown>

type SharedFilterQuery<T> = {
    gte: (column: string, value: string) => T
    or: (filters: string, options?: { foreignTable?: string; referencedTable?: string }) => T
}

type StatusFilterQuery<T> = {
    in: (column: string, values: readonly string[]) => T
    eq: (column: string, value: string) => T
    or: (filters: string, options?: { foreignTable?: string; referencedTable?: string }) => T
}

type SortableQuery<T> = {
    order: (column: string, options?: { ascending?: boolean }) => T
}

type RawOrderItem = RawRecord & {
    products?: RawRecord | null
    product_name?: string
    variant_name?: string
    quantity?: number
    price?: number
    total?: number
    product_variants?: NonNullable<Transaction['order_items']>[number]['product_variants']
}

type RawOrder = RawRecord & {
    id?: string
    telegram_user_id?: string
    total_amount?: number
    status?: string
    payment_status?: string
    payment_method?: string
    created_at?: string
    updated_at?: string
    notes?: string
    order_items?: RawOrderItem[]
    customers?: RawRecord | null
    customer_data?: RawRecord | null
    stores?: { name?: string } | null
}

const SEARCH_DEBOUNCE_MS = 400
const EXPORT_BATCH_SIZE = 1000
const EXPORT_PROCESSING_KEY = 'export'
const TRANSACTIONS_CACHE_TTL_MS = 60_000
const DASHBOARD_SUMMARY_CACHE_TTL_MS = 60_000
const TRANSACTIONS_AUTO_REFRESH_INTERVAL_MS = 20_000

const STATUS_COUNT_INITIAL_STATE: Record<TransactionStatusFilter, number> = {
    all: 0,
    pending: 0,
    completed: 0,
    cancelled: 0,
    failed: 0,
}

type TransactionsCacheSnapshot = {
    transactions: Transaction[]
    totalFilteredTransactions: number
    fetchedAt: number
}

type DashboardSummary = {
    statusCounts: Record<TransactionStatusFilter, number>
    totalRevenue: number
    processingAmount: number
    successRate: string
    averageOrderValue: number
}

type DashboardSummaryCacheSnapshot = {
    summary: DashboardSummary
    fetchedAt: number
}

const DASHBOARD_SUMMARY_INITIAL_STATE: DashboardSummary = {
    statusCounts: STATUS_COUNT_INITIAL_STATE,
    totalRevenue: 0,
    processingAmount: 0,
    successRate: '0.0',
    averageOrderValue: 0,
}

const transactionsCache = new Map<string, TransactionsCacheSnapshot>()
const dashboardSummaryCache = new Map<string, DashboardSummaryCacheSnapshot>()
const transactionsPending = new Map<string, Promise<TransactionsCacheSnapshot>>()
const dashboardSummaryPending = new Map<string, Promise<DashboardSummaryCacheSnapshot>>()

const isCacheFresh = (fetchedAt: number, ttlMs: number) => Date.now() - fetchedAt < ttlMs

const SEARCHABLE_ORDER_FIELDS = ['id', 'telegram_user_id', 'payment_method', 'notes'] as const

function getTransactionStatus(order: { payment_status?: string; status?: string }): Transaction['status'] {
    if (order.payment_status === 'failed' || order.status === 'failed') {
        return 'failed'
    }

    if (order.status === 'cancelled' || order.payment_status === 'refunded') {
        return 'cancelled'
    }

    if (order.payment_status === 'paid' || order.payment_status === 'confirmed') {
        return 'completed'
    }

    if (order.status === 'delivered' || order.status === 'completed') {
        return 'completed'
    }

    return 'pending'
}

function getStartDate(dateRange: DateRangeValue): Date | null {
    const now = new Date()

    if (dateRange === 'today') {
        const todayStart = new Date(now)
        todayStart.setHours(0, 0, 0, 0)
        return todayStart
    }

    const daysByRange: Record<Exclude<DateRangeValue, 'today'>, number> = {
        '7d': 7,
        '30d': 30,
        '90d': 90,
    }

    if (!(dateRange in daysByRange)) {
        return null
    }

    const dayOffset = daysByRange[dateRange as Exclude<DateRangeValue, 'today'>]
    return new Date(now.getTime() - dayOffset * 24 * 60 * 60 * 1000)
}

function applyStatusFilter<T extends StatusFilterQuery<T>>(query: T, status: TransactionStatusFilter): T {
    switch (status) {
        case 'pending':
            return query.or([
                'status.in.(pending,processing,confirmed,shipped)',
                'and(status.is.null,payment_status.eq.pending)',
                'and(status.is.null,payment_status.is.null)',
            ].join(','))
        case 'completed':
            return query.or('payment_status.eq.paid,payment_status.eq.confirmed,status.in.(completed,delivered)')
        case 'cancelled':
            return query.or('status.eq.cancelled,payment_status.eq.refunded')
        case 'failed':
            return query.or('status.eq.failed,payment_status.eq.failed')
        case 'all':
        default:
            return query
    }
}

function applySort<T extends SortableQuery<T>>(query: T, sortBy: TransactionSortValue): T {
    switch (sortBy) {
        case 'oldest':
            return query.order('created_at', { ascending: true })
        case 'amount_desc':
            return query.order('total_amount', { ascending: false })
        case 'amount_asc':
            return query.order('total_amount', { ascending: true })
        case 'newest':
        default:
            return query.order('created_at', { ascending: false })
    }
}

function toQuotedCsvCell(value: string): string {
    return `"${value.replace(/"/g, '""')}"`
}

function buildExportFileName(): string {
    return `transactions-${new Date().toISOString().slice(0, 10)}.csv`
}

function buildActionKey(type: 'external' | 'invoice' | 'cancel' | 'refund', transactionId: string): string {
    return `${type}-${transactionId}`
}

function extractCustomerName(customerData: RawRecord, telegramUserId: string): string {
    const firstName = typeof customerData.first_name === 'string' ? customerData.first_name : ''
    const lastName = typeof customerData.last_name === 'string' ? customerData.last_name : ''
    const username = typeof customerData.username === 'string' ? customerData.username : ''

    if (firstName) {
        return `${firstName} ${lastName}`.trim()
    }

    if (username) {
        return username
    }

    return `User ${telegramUserId.slice(-4)}`
}

function extractCustomerTelegram(customerData: RawRecord): string | undefined {
    const username = typeof customerData.username === 'string' ? customerData.username : ''
    return username ? `@${username}` : undefined
}

function mapOrderItem(item: RawOrderItem): NonNullable<Transaction['order_items']>[number] {
    const products = (item.products as RawRecord | null) || {}

    return {
        product_name: String(products.name || item.product_name || 'Produk tidak diketahui'),
        variant_name: typeof item.variant_name === 'string' ? item.variant_name : undefined,
        quantity: Number(item.quantity || 1),
        price: Number(item.price || 0),
        total: Number(item.total || 0),
        product_variants: item.product_variants,
    }
}

function mapOrderToTransaction(order: RawOrder): Transaction {
    const customerData = (order.customers as RawRecord | null) || (order.customer_data as RawRecord | null) || {}
    const telegramUserId = String(order.telegram_user_id || '')
    const orderStatus = String(order.status || '')
    const paymentStatus = String(order.payment_status || '')

    return {
        id: String(order.id || ''),
        order_id: String(order.id || ''),
        telegram_user_id: telegramUserId,
        customer_name: extractCustomerName(customerData, telegramUserId),
        customer_telegram: extractCustomerTelegram(customerData),
        total_amount: Number(order.total_amount || 0),
        status: getTransactionStatus({ status: orderStatus, payment_status: paymentStatus }),
        raw_status: orderStatus,
        payment_status: (paymentStatus as Transaction['payment_status']) || undefined,
        payment_method: (order.payment_method as string) || 'Telegram Bot',
        created_at: String(order.created_at || ''),
        updated_at: String(order.updated_at || ''),
        notes: (order.notes as string) || undefined,
        order_items: Array.isArray(order.order_items) ? order.order_items.map(mapOrderItem) : [],
        store_name: order.stores?.name,
        bot_name: order.stores?.name || 'Telegram Bot',
    }
}

function mapOrdersToTransactions(orders: RawOrder[]): Transaction[] {
    return orders.map(mapOrderToTransaction)
}

function sanitizeSearchTerm(value: string): string {
    return value.trim().replace(/[,%]/g, '')
}

function buildSearchFilters(value: string): string {
    return SEARCHABLE_ORDER_FIELDS.map((field) => `${field}.ilike.%${value}%`).join(',')
}

function buildTransactionsCacheKey(
    userId: string,
    page: number,
    itemsPerPage: number,
    filterStatus: TransactionStatusFilter,
    sortBy: TransactionSortValue,
    dateRange: DateRangeValue,
    debouncedSearchTerm: string,
): string {
    return [userId, page, itemsPerPage, filterStatus, sortBy, dateRange, debouncedSearchTerm].join('|')
}

function buildDashboardSummaryCacheKey(
    userId: string,
    dateRange: DateRangeValue,
    debouncedSearchTerm: string,
): string {
    return [userId, dateRange, debouncedSearchTerm].join('|')
}

function buildDashboardSummary(orders: RawOrder[]): DashboardSummary {
    const statusCounts: Record<TransactionStatusFilter, number> = {
        ...STATUS_COUNT_INITIAL_STATE,
    }

    let totalRevenue = 0
    let processingAmount = 0

    orders.forEach((order) => {
        const status = getTransactionStatus({
            status: typeof order.status === 'string' ? order.status : undefined,
            payment_status: typeof order.payment_status === 'string' ? order.payment_status : undefined,
        })
        const amount = Number(order.total_amount || 0)

        statusCounts.all += 1
        statusCounts[status] += 1

        if (status === 'pending') {
            processingAmount += amount
        }

        if (order.payment_status === 'paid' || order.payment_status === 'confirmed') {
            totalRevenue += amount
        }
    })

    const successRate = statusCounts.all > 0
        ? ((statusCounts.completed / statusCounts.all) * 100).toFixed(1)
        : '0.0'

    const averageOrderValue = statusCounts.completed > 0
        ? totalRevenue / statusCounts.completed
        : 0

    return {
        statusCounts,
        totalRevenue,
        processingAmount,
        successRate,
        averageOrderValue,
    }
}

export default function TransactionsPage() {
    const router = useRouter()
    const { user } = useAuth()
    const supabase = useMemo(() => createClientComponentSupabase(), [])

    const [transactions, setTransactions] = useState<Transaction[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [searchTerm, setSearchTerm] = useState('')
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')
    const [filterStatus, setFilterStatus] = useState<TransactionStatusFilter>('all')
    const [sortBy, setSortBy] = useState<TransactionSortValue>('newest')
    const [dateRange, setDateRange] = useState<DateRangeValue>('30d')
    const [currentPage, setCurrentPage] = useState(1)
    const [itemsPerPage, setItemsPerPage] = useState(10)
    const [totalFilteredTransactions, setTotalFilteredTransactions] = useState(0)
    const [showTutorialModal, setShowTutorialModal] = useState(false)
    const [isRefreshing, setIsRefreshing] = useState(false)

    const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)
    const [showDetailModal, setShowDetailModal] = useState(false)
    const [openDropdownId, setOpenDropdownId] = useState<string | null>(null)
    const [processingAction, setProcessingAction] = useState<string | null>(null)

    const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary>(DASHBOARD_SUMMARY_INITIAL_STATE)

    const generateInvoiceMutation = useGenerateInvoice()
    const cancelTransactionMutation = useCancelTransaction()
    const refundTransactionMutation = useRefundTransaction()
    const { stats: withdrawalStats } = useWithdrawalStats()

    const applySharedFilters = useCallback(<T extends SharedFilterQuery<T>>(query: T): T => {
        let next = query
        const startDate = getStartDate(dateRange)

        if (startDate) {
            next = next.gte('created_at', startDate.toISOString())
        }

        const searchValue = sanitizeSearchTerm(debouncedSearchTerm)
        if (searchValue) {
            next = next.or(buildSearchFilters(searchValue))
        }

        return next
    }, [dateRange, debouncedSearchTerm])

    const fetchDashboardSummary = useCallback(async (options?: { force?: boolean }) => {
        if (!user?.id) {
            setDashboardSummary(DASHBOARD_SUMMARY_INITIAL_STATE)
            return
        }

        const cacheKey = buildDashboardSummaryCacheKey(user.id, dateRange, debouncedSearchTerm)

        if (!options?.force) {
            const cachedSummary = dashboardSummaryCache.get(cacheKey)
            if (cachedSummary && isCacheFresh(cachedSummary.fetchedAt, DASHBOARD_SUMMARY_CACHE_TTL_MS)) {
                setDashboardSummary(cachedSummary.summary)
                return
            }
        }

        try {
            if (!dashboardSummaryPending.has(cacheKey)) {
                dashboardSummaryPending.set(
                    cacheKey,
                    Promise.resolve((async () => {
                        let offset = 0
                        let hasMore = true
                        let orders: RawOrder[] = []

                        while (hasMore) {
                            let query = supabase
                                .from('orders')
                                .select('status,payment_status,total_amount,stores!inner (user_id)')
                                .eq('stores.user_id', user.id)

                            query = applySharedFilters(query)
                            query = query.range(offset, offset + EXPORT_BATCH_SIZE - 1)

                            const { data, error: summaryError } = await query
                            if (summaryError) {
                                throw summaryError
                            }

                            const batch = (data || []) as RawOrder[]
                            orders = orders.concat(batch)
                            offset += EXPORT_BATCH_SIZE
                            hasMore = batch.length === EXPORT_BATCH_SIZE
                        }

                        const snapshot: DashboardSummaryCacheSnapshot = {
                            summary: buildDashboardSummary(orders),
                            fetchedAt: Date.now(),
                        }

                        dashboardSummaryCache.set(cacheKey, snapshot)
                        return snapshot
                    })()).finally(() => {
                        dashboardSummaryPending.delete(cacheKey)
                    }),
                )
            }

            const snapshot = await dashboardSummaryPending.get(cacheKey)
            if (snapshot) {
                setDashboardSummary(snapshot.summary)
            }
        } catch (statusError) {
            toast.error(statusError instanceof Error ? statusError.message : 'Gagal memuat ringkasan status transaksi')
        }
    }, [applySharedFilters, debouncedSearchTerm, dateRange, supabase, user?.id])

    const fetchTransactions = useCallback(async (options?: { force?: boolean; silent?: boolean }) => {
        if (!user?.id) {
            setTransactions([])
            setTotalFilteredTransactions(0)
            setLoading(false)
            return
        }

        const shouldToggleLoading = !options?.silent

        const cacheKey = buildTransactionsCacheKey(
            user.id,
            currentPage,
            itemsPerPage,
            filterStatus,
            sortBy,
            dateRange,
            debouncedSearchTerm,
        )

        if (!options?.force) {
            const cachedTransactions = transactionsCache.get(cacheKey)
            if (cachedTransactions && isCacheFresh(cachedTransactions.fetchedAt, TRANSACTIONS_CACHE_TTL_MS)) {
                setTransactions(cachedTransactions.transactions)
                setTotalFilteredTransactions(cachedTransactions.totalFilteredTransactions)
                if (shouldToggleLoading) {
                    setLoading(false)
                }
                return
            }
        }

        try {
            if (shouldToggleLoading) {
                setLoading(true)
            }
            setError(null)

            if (!transactionsPending.has(cacheKey)) {
                transactionsPending.set(
                    cacheKey,
                    Promise.resolve((async () => {
                        const from = (currentPage - 1) * itemsPerPage
                        const to = from + itemsPerPage - 1

                        let query = supabase
                            .from('orders')
                            .select(
                                `
          *,
          order_items (
            *,
            products (name, category, product_type),
            product_variants (
              id,
              name,
              description,
              price
            )
          ),
          stores!inner (user_id, name),
          customers (
            telegram_id,
            first_name,
            last_name,
            username
          )
        `,
                                { count: 'exact' },
                            )
                            .eq('stores.user_id', user.id)

                        query = applySharedFilters(query)
                        query = applySort(query, sortBy)
                        query = applyStatusFilter(query, filterStatus)
                        query = query.range(from, to)

                        const { data, error: fetchError, count } = await query
                        if (fetchError) {
                            throw fetchError
                        }

                        const snapshot: TransactionsCacheSnapshot = {
                            transactions: mapOrdersToTransactions((data || []) as RawOrder[]),
                            totalFilteredTransactions: count || 0,
                            fetchedAt: Date.now(),
                        }

                        transactionsCache.set(cacheKey, snapshot)
                        return snapshot
                    })()).finally(() => {
                        transactionsPending.delete(cacheKey)
                    }),
                )
            }

            const snapshot = await transactionsPending.get(cacheKey)
            if (snapshot) {
                setTransactions(snapshot.transactions)
                setTotalFilteredTransactions(snapshot.totalFilteredTransactions)
            }
        } catch (fetchTransactionsError) {
            const errorMessage = fetchTransactionsError instanceof Error
                ? fetchTransactionsError.message
                : 'Gagal memuat data transaksi'

            if (!options?.silent) {
                setError(errorMessage)
            }
        } finally {
            if (shouldToggleLoading) {
                setLoading(false)
            }
        }
    }, [applySharedFilters, currentPage, dateRange, debouncedSearchTerm, filterStatus, itemsPerPage, sortBy, supabase, user?.id])

    const invalidateTransactionsCaches = useCallback(() => {
        transactionsCache.clear()
        dashboardSummaryCache.clear()
    }, [])

    useEffect(() => {
        void fetchTransactions()
    }, [fetchTransactions])

    useEffect(() => {
        void fetchDashboardSummary()
    }, [fetchDashboardSummary])

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            setDebouncedSearchTerm(searchTerm)
            setCurrentPage(1)
        }, SEARCH_DEBOUNCE_MS)

        return () => {
            window.clearTimeout(timeout)
        }
    }, [searchTerm])

    useEffect(() => {
        setCurrentPage(1)
    }, [filterStatus, dateRange, sortBy])

    useEffect(() => {
        if (!user?.id) {
            return
        }

        const refreshSilently = (force: boolean) => {
            void Promise.all([
                fetchTransactions({ force, silent: true }),
                fetchDashboardSummary({ force }),
            ])
        }

        const intervalId = window.setInterval(() => {
            if (document.visibilityState !== 'visible') {
                return
            }

            refreshSilently(false)
        }, TRANSACTIONS_AUTO_REFRESH_INTERVAL_MS)

        const handleFocus = () => {
            refreshSilently(true)
        }

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                refreshSilently(true)
            }
        }

        window.addEventListener('focus', handleFocus)
        document.addEventListener('visibilitychange', handleVisibilityChange)

        return () => {
            window.clearInterval(intervalId)
            window.removeEventListener('focus', handleFocus)
            document.removeEventListener('visibilitychange', handleVisibilityChange)
        }
    }, [fetchDashboardSummary, fetchTransactions, user?.id])

    useEffect(() => {
        const handleClickOutside = () => setOpenDropdownId(null)
        document.addEventListener('click', handleClickOutside)

        return () => {
            document.removeEventListener('click', handleClickOutside)
        }
    }, [])

    const handleViewDetail = useCallback((transaction: Transaction) => {
        setSelectedTransaction(transaction)
        setShowDetailModal(true)
        setOpenDropdownId(null)
    }, [])

    const handleExternalLink = useCallback(async (transaction: Transaction) => {
        try {
            setProcessingAction(buildActionKey('external', transaction.id))
            window.open(`/orders/${transaction.order_id}`, '_blank')
            toast.success('Membuka halaman detail order...')
        } catch {
            toast.error('Gagal membuka link eksternal')
        } finally {
            setProcessingAction(null)
            setOpenDropdownId(null)
        }
    }, [])

    const handleCopyTransactionId = useCallback(async (transactionId: string) => {
        try {
            await navigator.clipboard.writeText(transactionId)
            toast.success('ID transaksi berhasil disalin')
        } catch {
            toast.error('Gagal menyalin ID transaksi')
        }
    }, [])

    const handleDownloadInvoice = useCallback((transaction: Transaction) => {
        setProcessingAction(buildActionKey('invoice', transaction.id))

        generateInvoiceMutation.mutate(
            {
                transaction: {
                    id: transaction.id,
                    order_id: transaction.order_id,
                    total_amount: transaction.total_amount,
                    customer_name: transaction.customer_name,
                    created_at: transaction.created_at,
                    status: transaction.status,
                    items: transaction.order_items?.map((item) => ({
                        product_name: item.product_name,
                        quantity: item.quantity,
                        price: item.price,
                    })),
                },
            },
            {
                onSettled: () => setProcessingAction(null),
            },
        )
    }, [generateInvoiceMutation])

    const handleCancelTransaction = useCallback((transaction: Transaction) => {
        const isConfirmed = confirm(`Apakah Anda yakin ingin membatalkan transaksi ini?\n\nID Transaksi: ${transaction.id}\nNominal: Rp ${transaction.total_amount.toLocaleString('id-ID')}\n\nTransaksi yang dibatalkan tidak dapat dikembalikan.`)
        if (!isConfirmed) {
            return
        }

        setProcessingAction(buildActionKey('cancel', transaction.id))
        cancelTransactionMutation.mutate(transaction.id, {
            onSettled: () => {
                setProcessingAction(null)
                setOpenDropdownId(null)
                invalidateTransactionsCaches()
                void fetchTransactions({ force: true })
                void fetchDashboardSummary({ force: true })
            },
        })
    }, [cancelTransactionMutation, fetchDashboardSummary, fetchTransactions, invalidateTransactionsCaches])

    const handleRefundTransaction = useCallback((transaction: Transaction) => {
        const isConfirmed = confirm(`Apakah Anda yakin ingin refund transaksi ini?\n\nID Transaksi: ${transaction.id}\nNominal: Rp ${transaction.total_amount.toLocaleString('id-ID')}\n\nDana akan dikembalikan ke saldo customer dan tidak dapat dibatalkan.`)
        if (!isConfirmed) {
            return
        }

        setProcessingAction(buildActionKey('refund', transaction.id))
        refundTransactionMutation.mutate(transaction.id, {
            onSettled: () => {
                setProcessingAction(null)
                setOpenDropdownId(null)
                invalidateTransactionsCaches()
                void fetchTransactions({ force: true })
                void fetchDashboardSummary({ force: true })
            },
        })
    }, [fetchDashboardSummary, fetchTransactions, invalidateTransactionsCaches, refundTransactionMutation])

    const handleRefreshTransactions = useCallback(async () => {
        setIsRefreshing(true)
        try {
            invalidateTransactionsCaches()
            await Promise.all([fetchTransactions({ force: true }), fetchDashboardSummary({ force: true })])
            toast.success('Data transaksi diperbarui')
        } finally {
            setIsRefreshing(false)
        }
    }, [fetchDashboardSummary, fetchTransactions, invalidateTransactionsCaches])

    const handleExportTransactions = useCallback(async () => {
        if (!user?.id) {
            return
        }

        try {
            setProcessingAction(EXPORT_PROCESSING_KEY)

            let offset = 0
            let allOrders: RawOrder[] = []
            let hasMore = true

            while (hasMore) {
                let query = supabase
                    .from('orders')
                    .select(
                        `
            *,
            stores!inner (user_id, name),
            customers (
              first_name,
              last_name,
              username
            )
          `,
                    )
                    .eq('stores.user_id', user.id)

                query = applySharedFilters(query)
                query = applySort(query, sortBy)
                query = applyStatusFilter(query, filterStatus)
                query = query.range(offset, offset + EXPORT_BATCH_SIZE - 1)

                const { data, error: exportError } = await query
                if (exportError) {
                    throw exportError
                }

                const batch = (data || []) as RawOrder[]
                allOrders = allOrders.concat(batch)
                offset += EXPORT_BATCH_SIZE
                hasMore = batch.length === EXPORT_BATCH_SIZE
            }

            if (allOrders.length === 0) {
                toast.error('Tidak ada data untuk diekspor')
                return
            }

            const rows = mapOrdersToTransactions(allOrders)
            const headers = [
                'transaction_id',
                'order_id',
                'customer_name',
                'telegram_user_id',
                'amount',
                'status',
                'payment_status',
                'payment_method',
                'created_at',
            ]

            const csvRows = rows.map((transaction) => [
                transaction.id,
                transaction.order_id,
                toQuotedCsvCell(transaction.customer_name),
                transaction.telegram_user_id,
                transaction.total_amount,
                transaction.status,
                transaction.payment_status ?? '',
                toQuotedCsvCell(transaction.payment_method ?? ''),
                new Date(transaction.created_at).toISOString(),
            ].join(','))

            const csvContent = [headers.join(','), ...csvRows].join('\n')
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')

            link.href = url
            link.download = buildExportFileName()
            link.click()

            URL.revokeObjectURL(url)

            toast.success('Export transaksi berhasil')
        } catch (exportError) {
            toast.error(exportError instanceof Error ? exportError.message : 'Gagal export transaksi')
        } finally {
            setProcessingAction(null)
        }
    }, [applySharedFilters, filterStatus, sortBy, supabase, user?.id])

    const totalPages = Math.max(1, Math.ceil(totalFilteredTransactions / itemsPerPage))
    const startIndex = (currentPage - 1) * itemsPerPage
    const endIndex = startIndex + itemsPerPage

    const pageStats = dashboardSummary

    if (loading) {
        return (
            <div className="p-6 space-y-6">
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
                    <span className="ml-2 text-white/70">Memuat data transaksi...</span>
                </div>
            </div>
        )
    }

    if (error) {
        return (
            <div className="p-6 space-y-6">
                <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
                    <h3 className="text-red-400 font-semibold mb-2">Error</h3>
                    <p className="text-red-300">{error}</p>
                    <button
                        type="button"
                        onClick={() => {
                            setError(null)
                            setLoading(true)
                            void fetchTransactions()
                        }}
                        className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors"
                    >
                        Coba Lagi
                    </button>
                </div>
            </div>
        )
    }

    return (
        <ResponsiveDashboardLayout
            title="Manajemen Transaksi"
            description="Monitor semua transaksi dan pembayaran"
            actions={
                <div className="flex gap-2 sm:gap-3 w-full sm:w-auto">
                    <button
                        type="button"
                        className="bg-slate-700/60 hover:bg-slate-700/80 text-white/90 border border-slate-600/50 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm sm:text-base touch-target flex-1 sm:flex-none justify-center"
                        onClick={() => setShowTutorialModal(true)}
                        aria-label="Buka panduan transaksi"
                    >
                        <HelpCircle className="w-4 h-4" />
                        <span className="hidden sm:inline">Tutorial</span>
                        <span className="sm:hidden">Bantuan</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExportTransactions}
                        disabled={processingAction === EXPORT_PROCESSING_KEY}
                        className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm sm:text-base touch-target flex-1 sm:flex-none justify-center disabled:opacity-50"
                    >
                        {processingAction === EXPORT_PROCESSING_KEY
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : <Download className="w-4 h-4" />
                        }
                        <span>Export</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleRefreshTransactions}
                        disabled={isRefreshing}
                        className="bg-green-500/20 hover:bg-green-500/30 text-green-400 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm sm:text-base touch-target flex-1 sm:flex-none justify-center disabled:opacity-50"
                    >
                        <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                    </button>
                </div>
            }
        >
            <ResponsiveModal
                isOpen={showTutorialModal}
                onClose={() => setShowTutorialModal(false)}
                title="Panduan Transaksi"
                size="lg"
                contentClassName="space-y-4"
            >
                <div className="space-y-3 text-sm text-white/80">
                    <p>Pelajari cara memonitor dan mengelola transaksi:</p>
                    <ul className="list-disc list-inside space-y-2">
                        <li>Gunakan pencarian dan filter untuk menemukan transaksi spesifik.</li>
                        <li>Lihat detail transaksi dengan klik pada baris atau tombol aksi.</li>
                        <li>Gunakan date range untuk mempercepat query data transaksi besar.</li>
                        <li>Export data transaksi sesuai filter aktif untuk analisis lanjutan.</li>
                    </ul>
                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3">
                        <p className="text-blue-300">Tips: Gunakan refresh setelah proses cancel/refund agar data terbaru tampil.</p>
                    </div>
                </div>
            </ResponsiveModal>

            <div className="space-y-4 sm:space-y-6">
                <TransactionsStats
                    totalRevenue={pageStats.totalRevenue}
                    successRate={pageStats.successRate}
                    withdrawableAmount={withdrawalStats?.availableRevenue ?? 0}
                    processingAmount={pageStats.processingAmount}
                    pendingTransactions={pageStats.statusCounts.pending}
                    completedTransactions={pageStats.statusCounts.completed}
                    failedAndCancelledTransactions={pageStats.statusCounts.failed + pageStats.statusCounts.cancelled}
                    averageOrderValue={pageStats.averageOrderValue}
                    onWithdrawClick={() => router.push('/dashboard/withdrawals')}
                />

                <TransactionsFilters
                    searchTerm={searchTerm}
                    onSearchTermChange={setSearchTerm}
                    dateRange={dateRange}
                    onDateRangeChange={setDateRange}
                    sortBy={sortBy}
                    onSortByChange={setSortBy}
                    filterStatus={filterStatus}
                    onStatusChange={setFilterStatus}
                    statusCounts={pageStats.statusCounts}
                />

                <TransactionsTable
                    transactions={transactions}
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalFilteredTransactions={totalFilteredTransactions}
                    itemsPerPage={itemsPerPage}
                    startIndex={startIndex}
                    endIndex={endIndex}
                    processingAction={processingAction}
                    openDropdownId={openDropdownId}
                    setCurrentPage={setCurrentPage}
                    setItemsPerPage={setItemsPerPage}
                    setOpenDropdownId={setOpenDropdownId}
                    onViewDetail={handleViewDetail}
                    onExternalLink={handleExternalLink}
                    onCancelTransaction={handleCancelTransaction}
                    onRefundTransaction={handleRefundTransaction}
                />

                <TransactionDetailModal
                    isOpen={showDetailModal}
                    transaction={selectedTransaction}
                    processingAction={processingAction}
                    isGeneratingInvoice={generateInvoiceMutation.isPending}
                    onClose={() => setShowDetailModal(false)}
                    onCopyId={handleCopyTransactionId}
                    onDownloadInvoice={handleDownloadInvoice}
                />
            </div>
        </ResponsiveDashboardLayout>
    )
}