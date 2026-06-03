'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
    ChevronLeft,
    ChevronRight,
    Check,
    Clock,
    CreditCard,
    Crown,
    DollarSign,
    Download,
    Edit3,
    Eye,
    HelpCircle,
    Loader2,
    MessageCircle,
    MoreVertical,
    RefreshCw,
    Search,
    Star,
    TrendingDown,
    TrendingUp,
    User,
    X,
} from 'lucide-react'
import { toast } from 'sonner'
import { ResponsiveModal } from '@/components/ResponsiveModal'
import { useAuth } from '@/contexts/auth'
import { formatCurrency } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'
import { CustomerDetailModal } from './components/CustomerDetailModal'
import { SendMessageModal } from './components/SendMessageModal'
import {
    useExportCustomers,
    useFetchCustomerBalance,
    useSendMessage,
    useSyncCustomers,
    useUpdateCustomer,
} from './hooks'

type CustomerStatus = 'active' | 'blocked' | 'inactive'

interface Customer {
    id: string
    bot_id: string
    telegram_id: string
    telegram_user_id: string
    username?: string
    first_name: string
    last_name?: string
    full_name: string
    phone?: string
    email?: string
    language_code: string
    total_orders: number
    total_spent: number
    last_interaction: string
    status: CustomerStatus
    notes?: string
    block_reason?: string
    created_at: string
    updated_at: string
    balance?: number
    averageOrderValue: number
    firstOrderDate?: string
    lastOrderDate?: string
    favoriteProducts: string[]
}

interface EditForm {
    first_name: string
    last_name: string
    username: string
    phone: string
    email: string
    status: CustomerStatus
    notes: string
    block_reason: string
}

interface OrderItemProduct {
    name?: string | null
}

interface OrderItem {
    products?: OrderItemProduct | null
}

interface CustomerOrder {
    customer_id?: string | null
    payment_status?: string | null
    total_amount?: number | string | null
    created_at?: string | null
    order_items?: OrderItem[] | null
}

interface BotTokenRow {
    telegram_token?: string | null
}

interface CustomerDbRow {
    id: string
    bot_id: string
    telegram_id: string | number
    username?: string | null
    first_name?: string | null
    last_name?: string | null
    phone?: string | null
    email?: string | null
    language_code?: string | null
    total_orders?: number | null
    total_spent?: number | null
    last_interaction?: string | null
    status?: string | null
    notes?: string | null
    block_reason?: string | null
    created_at: string
    updated_at: string
    balance?: number | null
}

type StatusFilter = 'all' | 'active' | 'inactive' | 'vip' | 'blocked'
type SortKey = 'name' | 'totalSpent' | 'totalOrders' | 'rating'

const VIP_SPENT_THRESHOLD = 500000
const DEFAULT_LANGUAGE_CODE = 'id'
const DAY_IN_MS = 24 * 60 * 60 * 1000
const CUSTOMERS_CACHE_TTL_MS = 90_000
const CUSTOMER_BALANCE_CACHE_TTL_MS = 60_000
const DEFAULT_CUSTOMERS_PAGE_SIZE = 20
const CUSTOMER_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const

type CustomersCacheSnapshot = {
    customers: Customer[]
    fetchedAt: number
}

type CustomerBalanceSnapshot = {
    balance: number
    total_spent: number
    fetchedAt: number
}

const customersCacheByUserId = new Map<string, CustomersCacheSnapshot>()
const customerBalanceCacheByKey = new Map<string, CustomerBalanceSnapshot>()

const isCacheFresh = (fetchedAt: number, ttlMs: number) => Date.now() - fetchedAt < ttlMs
const createBalanceCacheKey = (telegramUserId: string, botId: string) => `${botId}:${telegramUserId}`

const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
    { value: 'all', label: 'Semua Status' },
    { value: 'active', label: 'Aktif' },
    { value: 'inactive', label: 'Tidak Aktif' },
    { value: 'vip', label: 'VIP' },
    { value: 'blocked', label: 'Diblokir' },
]

const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
    { value: 'name', label: 'Urutkan: Nama' },
    { value: 'totalSpent', label: 'Urutkan: Total Belanja' },
    { value: 'totalOrders', label: 'Urutkan: Total Order' },
    { value: 'rating', label: 'Urutkan: Rating' },
]

const STATUS_BADGE_CLASS: Record<CustomerStatus, string> = {
    active: 'bg-green-500/20 text-green-300 border border-green-500/30',
    inactive: 'bg-gray-500/20 text-gray-300 border border-gray-500/30',
    blocked: 'bg-red-500/20 text-red-300 border border-red-500/30',
}

const STATUS_DOT_CLASS: Record<CustomerStatus, string> = {
    active: 'bg-green-400',
    inactive: 'bg-gray-400',
    blocked: 'bg-red-400',
}

const INITIAL_EDIT_FORM: EditForm = {
    first_name: '',
    last_name: '',
    username: '',
    phone: '',
    email: '',
    status: 'active',
    notes: '',
    block_reason: '',
}

const formatErrorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Terjadi kesalahan')

const toUpdatePayload = (form: EditForm): Record<string, unknown> => ({
    first_name: form.first_name,
    last_name: form.last_name,
    username: form.username,
    phone: form.phone,
    email: form.email,
    status: form.status,
    notes: form.notes,
    block_reason: form.block_reason,
})

const toNumber = (value: unknown): number => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
}

const isCustomerStatus = (value: unknown): value is CustomerStatus =>
    value === 'active' || value === 'inactive' || value === 'blocked'

const toCustomerStatus = (value: unknown): CustomerStatus => (isCustomerStatus(value) ? value : 'inactive')

const getStatusLabel = (status: CustomerStatus): string => {
    if (status === 'active') {
        return 'Aktif'
    }
    if (status === 'inactive') {
        return 'Tidak Aktif'
    }
    return 'Diblokir'
}

const getStatusIcon = (status: CustomerStatus) => {
    if (status === 'active') {
        return <User className="w-3 h-3" />
    }
    if (status === 'inactive') {
        return <Clock className="w-3 h-3" />
    }
    return <X className="w-3 h-3" />
}

const getDaysSince = (dateString: string | null | undefined): number => {
    if (!dateString) {
        return 999
    }

    const dateValue = new Date(dateString).getTime()
    if (!Number.isFinite(dateValue)) {
        return 999
    }

    return Math.floor((Date.now() - dateValue) / DAY_IN_MS)
}

const deriveStatus = (sourceStatus: CustomerStatus, totalSpent: number, lastInteraction: string): CustomerStatus => {
    if (sourceStatus !== 'active') {
        return sourceStatus
    }

    if (totalSpent > VIP_SPENT_THRESHOLD) {
        return 'active'
    }

    const daysSinceLastOrder = getDaysSince(lastInteraction)
    if (daysSinceLastOrder <= 7) {
        return 'active'
    }

    return 'inactive'
}

const getCustomerRating = (customer: Customer): number => {
    const orderScore = Math.min(customer.total_orders / 20, 2)
    const spendScore = Math.min(customer.total_spent / 1_000_000, 2)
    const recencyDays = getDaysSince(customer.last_interaction)
    const recencyScore = recencyDays <= 7 ? 1 : recencyDays <= 30 ? 0.5 : 0
    return Math.min(5, Math.max(0, 1 + orderScore + spendScore + recencyScore))
}

const buildFullName = (firstName: string, lastName: string, username: string | undefined, telegramId: string): string => {
    const fullName = `${firstName} ${lastName}`.trim()
    if (fullName) {
        return fullName
    }

    if (username) {
        return username
    }

    return `User ${telegramId.slice(-4)}`
}

const safeDate = (value: string | undefined) => {
    if (!value) {
        return '-'
    }

    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? '-' : parsed.toLocaleDateString('id-ID')
}

const buildBalanceSeed = (customerList: Customer[]): Record<string, { balance: number; total_spent: number }> => {
    return customerList.reduce<Record<string, { balance: number; total_spent: number }>>((accumulator, customer) => {
        accumulator[customer.telegram_user_id] = {
            balance: toNumber(customer.balance),
            total_spent: customer.total_spent,
        }
        return accumulator
    }, {})
}

const mapCustomer = (customer: CustomerDbRow, orders: CustomerOrder[]): Customer => {
    const paidOrders = orders.filter((order) => order.payment_status === 'paid')
    const calculatedTotalOrders = paidOrders.length
    const calculatedTotalSpent = paidOrders.reduce((sum, order) => sum + toNumber(order.total_amount), 0)

    const dbTotalOrders = toNumber(customer.total_orders)
    const dbTotalSpent = toNumber(customer.total_spent)
    const finalTotalOrders = dbTotalOrders > 0 ? dbTotalOrders : calculatedTotalOrders
    const finalTotalSpent = dbTotalSpent > 0 ? dbTotalSpent : calculatedTotalSpent

    const productSet = new Set<string>()
    orders.forEach((order) => {
        order.order_items?.forEach((item) => {
            const productName = item.products?.name?.trim()
            if (productName) {
                productSet.add(productName)
            }
        })
    })

    const orderDates = orders
        .map((order) => order.created_at)
        .filter((value): value is string => Boolean(value))
    const telegramId = String(customer.telegram_id)
    const firstName = customer.first_name?.trim() ?? ''
    const lastName = customer.last_name?.trim() ?? ''
    const username = customer.username?.trim() || undefined
    const initialStatus = toCustomerStatus(customer.status)
    const interactionDate = customer.last_interaction ?? customer.updated_at

    return {
        id: customer.id,
        bot_id: customer.bot_id,
        telegram_id: telegramId,
        telegram_user_id: telegramId,
        username,
        first_name: firstName,
        last_name: lastName || undefined,
        full_name: buildFullName(firstName, lastName, username, telegramId),
        phone: customer.phone?.trim() || undefined,
        email: customer.email?.trim() || undefined,
        language_code: customer.language_code || DEFAULT_LANGUAGE_CODE,
        total_orders: finalTotalOrders,
        total_spent: finalTotalSpent,
        last_interaction: interactionDate,
        status: deriveStatus(initialStatus, finalTotalSpent, interactionDate),
        notes: customer.notes || undefined,
        block_reason: customer.block_reason || undefined,
        created_at: customer.created_at,
        updated_at: customer.updated_at,
        balance: toNumber(customer.balance),
        averageOrderValue: finalTotalOrders > 0 ? finalTotalSpent / finalTotalOrders : 0,
        firstOrderDate: orderDates.length > 0 ? orderDates[orderDates.length - 1] : undefined,
        lastOrderDate: orderDates.length > 0 ? orderDates[0] : undefined,
        favoriteProducts: Array.from(productSet).slice(0, 3),
    }
}

export default function CustomersPage() {
    const { user } = useAuth()
    const supabase = useMemo(() => createClientComponentSupabase(), [])

    const [customers, setCustomers] = useState<Customer[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [searchTerm, setSearchTerm] = useState('')
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
    const [sortBy, setSortBy] = useState<SortKey>('totalSpent')
    const [currentPage, setCurrentPage] = useState(1)
    const [itemsPerPage, setItemsPerPage] = useState<number>(DEFAULT_CUSTOMERS_PAGE_SIZE)

    const [balanceData, setBalanceData] = useState<Record<string, { balance: number; total_spent: number }>>({})
    const [loadingBalances, setLoadingBalances] = useState<Record<string, boolean>>({})
    const [syncLoading, setSyncLoading] = useState(false)

    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
    const [isMessageModalOpen, setIsMessageModalOpen] = useState(false)
    const [isEditModalOpen, setIsEditModalOpen] = useState(false)
    const [isExportLoading, setIsExportLoading] = useState(false)
    const [showMoreActions, setShowMoreActions] = useState<Record<string, boolean>>({})
    const [showTutorialModal, setShowTutorialModal] = useState(false)

    const [messageSending, setMessageSending] = useState(false)
    const [editForm, setEditForm] = useState<EditForm>(INITIAL_EDIT_FORM)
    const [editLoading, setEditLoading] = useState(false)

    const [isBlockReasonModalOpen, setIsBlockReasonModalOpen] = useState(false)
    const [blockReasonInput, setBlockReasonInput] = useState('')
    const [customerToBlock, setCustomerToBlock] = useState<Customer | null>(null)

    const syncCustomersMutation = useSyncCustomers()
    const fetchBalanceMutation = useFetchCustomerBalance()
    const sendMessageMutation = useSendMessage()
    const updateCustomerMutation = useUpdateCustomer()
    const exportCustomersMutation = useExportCustomers()

    const filteredCustomers = useMemo(() => {
        const normalizedSearch = searchTerm.trim().toLowerCase()

        return customers.filter((customer) => {
            const searchableContent = [
                customer.full_name,
                customer.username || '',
                customer.telegram_id,
                customer.first_name,
                customer.last_name || '',
            ]
                .join(' ')
                .toLowerCase()

            const matchesSearch = normalizedSearch.length === 0 || searchableContent.includes(normalizedSearch)
            const matchesStatus =
                statusFilter === 'all'
                || (statusFilter === 'vip' ? customer.total_spent > VIP_SPENT_THRESHOLD : customer.status === statusFilter)

            return matchesSearch && matchesStatus
        })
    }, [customers, searchTerm, statusFilter])

    const sortedCustomers = useMemo(() => {
        return [...filteredCustomers].sort((a, b) => {
            if (sortBy === 'name') {
                return a.full_name.localeCompare(b.full_name)
            }
            if (sortBy === 'totalSpent') {
                return b.total_spent - a.total_spent
            }
            if (sortBy === 'totalOrders') {
                return b.total_orders - a.total_orders
            }

            return getCustomerRating(b) - getCustomerRating(a)
        })
    }, [filteredCustomers, sortBy])

    const totalFilteredCustomers = sortedCustomers.length
    const totalPages = Math.max(1, Math.ceil(totalFilteredCustomers / itemsPerPage))

    const paginatedCustomers = useMemo(() => {
        const start = (currentPage - 1) * itemsPerPage
        return sortedCustomers.slice(start, start + itemsPerPage)
    }, [currentPage, itemsPerPage, sortedCustomers])

    const rangeStart = totalFilteredCustomers === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1
    const rangeEnd = Math.min(currentPage * itemsPerPage, totalFilteredCustomers)

    const totalCustomers = customers.length
    const activeCustomers = customers.filter((customer) => customer.status === 'active').length
    const vipCustomers = customers.filter((customer) => customer.total_spent > VIP_SPENT_THRESHOLD).length
    const totalRevenue = customers.reduce((sum, customer) => sum + customer.total_spent, 0)
    const totalBalance = customers.reduce((sum, customer) => sum + toNumber(customer.balance), 0)

    const growthStats = useMemo(() => {
        const now = new Date()
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59)

        const lastMonthCustomers = customers.filter((customer) => {
            const createdAt = new Date(customer.created_at)
            return createdAt >= lastMonthStart && createdAt <= lastMonthEnd
        })

        const lastMonthActiveCustomers = lastMonthCustomers.filter((customer) => customer.status === 'active').length
        const lastMonthRevenue = lastMonthCustomers.reduce((sum, customer) => sum + customer.total_spent, 0)

        const totalGrowth = lastMonthCustomers.length > 0
            ? ((totalCustomers - lastMonthCustomers.length) / lastMonthCustomers.length) * 100
            : 0

        const activeGrowth = lastMonthActiveCustomers > 0
            ? ((activeCustomers - lastMonthActiveCustomers) / lastMonthActiveCustomers) * 100
            : 0

        const revenueGrowth = lastMonthRevenue > 0 ? ((totalRevenue - lastMonthRevenue) / lastMonthRevenue) * 100 : 0

        return { totalGrowth, activeGrowth, revenueGrowth }
    }, [activeCustomers, customers, totalCustomers, totalRevenue])

    const fetchCustomers = useCallback(async (options?: { force?: boolean }) => {
        const userId = user?.id
        if (!userId) {
            setCustomers([])
            setBalanceData({})
            setLoading(false)
            setError('User not authenticated')
            return
        }

        try {
            setLoading(true)
            setError(null)

            const cachedCustomers = customersCacheByUserId.get(userId)
            if (!options?.force && cachedCustomers && isCacheFresh(cachedCustomers.fetchedAt, CUSTOMERS_CACHE_TTL_MS)) {
                setCustomers(cachedCustomers.customers)
                setBalanceData(buildBalanceSeed(cachedCustomers.customers))
                return
            }

            const { data: customersData, error: customersError } = await supabase
                .from('customers')
                .select(
                    `
                    id,
                    bot_id,
                    telegram_id,
                    username,
                    first_name,
                    last_name,
                    phone,
                    email,
                    language_code,
                    total_orders,
                    total_spent,
                    last_interaction,
                    status,
                    notes,
                    block_reason,
                    created_at,
                    updated_at,
                    balance,
                    bots!inner (user_id)
                    `,
                )
                .eq('bots.user_id', userId)
                .order('total_spent', { ascending: false })

            if (customersError) {
                throw new Error(`Database error: ${customersError.message}`)
            }

            const normalizedCustomers = (customersData ?? []) as CustomerDbRow[]
            if (normalizedCustomers.length === 0) {
                setCustomers([])
                setBalanceData({})
                customersCacheByUserId.set(userId, {
                    customers: [],
                    fetchedAt: Date.now(),
                })
                return
            }

            const enrichedCustomers = normalizedCustomers.map((customer): Customer => mapCustomer(customer, []))

            setCustomers(enrichedCustomers)
            setBalanceData(buildBalanceSeed(enrichedCustomers))
            customersCacheByUserId.set(userId, {
                customers: enrichedCustomers,
                fetchedAt: Date.now(),
            })
        } catch (fetchError) {
            setError(formatErrorMessage(fetchError))
            setCustomers([])
            setBalanceData({})
        } finally {
            setLoading(false)
        }
    }, [supabase, user?.id])

    const handleSyncCustomers = async () => {
        try {
            setSyncLoading(true)
            const result = await syncCustomersMutation.mutateAsync()
            if (result.success) {
                await fetchCustomers({ force: true })
            }
        } catch (syncError) {
            toast.error('Gagal sinkronisasi customer', {
                description: formatErrorMessage(syncError),
            })
        } finally {
            setSyncLoading(false)
        }
    }

    const handleFetchCustomerBalance = useCallback(
        async (telegramUserId: string, botId: string) => {
            const cacheKey = createBalanceCacheKey(telegramUserId, botId)

            const cachedBalance = customerBalanceCacheByKey.get(cacheKey)
            if (cachedBalance && isCacheFresh(cachedBalance.fetchedAt, CUSTOMER_BALANCE_CACHE_TTL_MS)) {
                setBalanceData((previous) => ({
                    ...previous,
                    [telegramUserId]: {
                        balance: cachedBalance.balance,
                        total_spent: cachedBalance.total_spent,
                    },
                }))
                return
            }

            try {
                setLoadingBalances((previous) => ({ ...previous, [telegramUserId]: true }))

                const result = await fetchBalanceMutation.mutateAsync({ telegramUserId, botId })
                const balancePayload = result.data
                if (result.success && balancePayload) {
                    const resolvedBalance = toNumber(balancePayload.balance)
                    const resolvedTotalSpent = toNumber(balancePayload.total_spent)

                    customerBalanceCacheByKey.set(cacheKey, {
                        balance: resolvedBalance,
                        total_spent: resolvedTotalSpent,
                        fetchedAt: Date.now(),
                    })

                    setBalanceData((previous) => ({
                        ...previous,
                        [telegramUserId]: {
                            balance: resolvedBalance,
                            total_spent: resolvedTotalSpent,
                        },
                    }))
                }
            } catch {
                setBalanceData((previous) => ({
                    ...previous,
                    [telegramUserId]: {
                        balance: 0,
                        total_spent: 0,
                    },
                }))
            } finally {
                setLoadingBalances((previous) => ({ ...previous, [telegramUserId]: false }))
            }
        },
        [fetchBalanceMutation],
    )

    const handleViewCustomer = (customer: Customer) => {
        setSelectedCustomer(customer)
        setIsDetailModalOpen(true)
    }

    const handleSendMessage = (customer: Customer) => {
        setSelectedCustomer(customer)
        setIsMessageModalOpen(true)
    }

    const handleEditCustomer = (customer: Customer) => {
        setSelectedCustomer(customer)
        setEditForm({
            first_name: customer.first_name || '',
            last_name: customer.last_name || '',
            username: customer.username || '',
            phone: customer.phone || '',
            email: customer.email || '',
            status: customer.status,
            notes: customer.notes || '',
            block_reason: customer.block_reason || '',
        })
        setIsEditModalOpen(true)
    }

    const submitEdit = async () => {
        if (!selectedCustomer) {
            return
        }

        try {
            setEditLoading(true)
            await updateCustomerMutation.mutateAsync({
                customer_id: selectedCustomer.id,
                updates: toUpdatePayload(editForm),
            })

            setIsEditModalOpen(false)
            await fetchCustomers({ force: true })
        } catch (submitError) {
            toast.error('Gagal mengupdate customer', {
                description: formatErrorMessage(submitError),
            })
        } finally {
            setEditLoading(false)
        }
    }

    const processBlockUnblock = async (customer: Customer, newStatus: CustomerStatus, blockReason: string) => {
        const action = newStatus === 'blocked' ? 'memblokir' : 'membuka blokir'

        try {
            const updates: Record<string, unknown> = {
                status: newStatus,
                block_reason: newStatus === 'blocked' ? blockReason.trim() : '',
            }

            const result = await updateCustomerMutation.mutateAsync({
                customer_id: customer.id,
                updates,
            })

            if (result.success) {
                toast.success(`Berhasil ${action} customer!`, {
                    description: `${customer.full_name} telah di${action}`,
                })
                await fetchCustomers({ force: true })
            }
        } catch {
            toast.error(`Gagal ${action} customer`, {
                description: 'Terjadi kesalahan koneksi',
            })
        }
    }

    const handleBlockCustomer = async (customer: Customer) => {
        const newStatus: CustomerStatus = customer.status === 'blocked' ? 'active' : 'blocked'

        if (newStatus === 'blocked') {
            setCustomerToBlock(customer)
            setBlockReasonInput('')
            setIsBlockReasonModalOpen(true)
            return
        }

        await processBlockUnblock(customer, newStatus, '')
    }

    const toggleMoreActions = (customerId: string) => {
        setShowMoreActions((previous) => ({
            ...previous,
            [customerId]: !previous[customerId],
        }))
    }

    const handleExportData = async () => {
        if (sortedCustomers.length === 0) {
            toast.error('Tidak ada data customer untuk diexport')
            return
        }

        try {
            setIsExportLoading(true)

            const exportData = sortedCustomers.map((customer) => ({
                'Nama Lengkap': customer.full_name,
                Username: customer.username || '-',
                'Telegram ID': customer.telegram_id,
                Phone: customer.phone || '-',
                Email: customer.email || '-',
                Status: getStatusLabel(customer.status),
                'Total Order': customer.total_orders,
                'Total Belanja': customer.total_spent,
                'Rata-rata Nilai Order': customer.averageOrderValue,
                Saldo: balanceData[customer.telegram_user_id]?.balance || 0,
                'Produk Favorit': customer.favoriteProducts.join(', ') || '-',
                'Terakhir Berinteraksi': safeDate(customer.last_interaction),
                'Bergabung Sejak': safeDate(customer.created_at),
                Notes: customer.notes || '-',
            }))

            const result = await exportCustomersMutation.mutateAsync({
                customers: exportData,
                totalCustomers,
                activeCustomers,
                vipCustomers,
                totalRevenue,
                totalBalance,
            })

            if (result.success && result.data) {
                const url = window.URL.createObjectURL(result.data)
                const anchor = document.createElement('a')
                anchor.style.display = 'none'
                anchor.href = url
                anchor.download = `customers-export-${new Date().toISOString().split('T')[0]}.xlsx`
                document.body.appendChild(anchor)
                anchor.click()

                setTimeout(() => {
                    window.URL.revokeObjectURL(url)
                    document.body.removeChild(anchor)
                }, 100)

                toast.success('Data berhasil diexport!', {
                    description: `File Excel dengan ${exportData.length} customers telah diunduh`,
                })
            }
        } catch (exportError) {
            toast.error('Gagal export data', {
                description: formatErrorMessage(exportError),
            })
        } finally {
            setIsExportLoading(false)
        }
    }

    useEffect(() => {
        void fetchCustomers()
    }, [fetchCustomers])

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement
            if (!target.closest('[data-actions-menu="true"]')) {
                setShowMoreActions({})
            }
        }

        document.addEventListener('click', handleClickOutside)
        return () => {
            document.removeEventListener('click', handleClickOutside)
        }
    }, [])

    useEffect(() => {
        if (!selectedCustomer) {
            return
        }

        void handleFetchCustomerBalance(selectedCustomer.telegram_user_id, selectedCustomer.bot_id)
    }, [handleFetchCustomerBalance, selectedCustomer])

    useEffect(() => {
        setCurrentPage(1)
    }, [searchTerm, sortBy, statusFilter])

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages)
        }
    }, [currentPage, totalPages])

    if (loading) {
        return (
            <div className="p-6 space-y-6">
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
                    <span className="ml-2 text-white/70">Memuat data customers...</span>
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
                        onClick={() => {
                            setError(null)
                            setLoading(true)
                            void fetchCustomers()
                        }}
                        className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors"
                        type="button"
                    >
                        Coba Lagi
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen p-3 sm:p-4 lg:p-6">
            <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6 lg:space-y-8">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                        <h1 className="text-xl xs:text-2xl sm:text-3xl lg:text-4xl font-bold bg-gradient-to-r from-white to-gray-300 bg-clip-text text-transparent leading-tight">
                            Customer Management
                        </h1>
                        <p className="text-gray-400 mt-1 sm:mt-2 text-xs sm:text-sm lg:text-base">Kelola dan pantau data customer</p>
                    </div>

                    <div className="flex flex-col xs:flex-row gap-2 sm:gap-3">
                        <button
                            type="button"
                            onClick={handleSyncCustomers}
                            disabled={syncLoading}
                            className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white px-3 xs:px-4 sm:px-6 py-2 xs:py-2.5 sm:py-3 rounded-lg sm:rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-2 text-xs xs:text-sm sm:text-base min-h-[40px] touch-target"
                        >
                            <RefreshCw className={`w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 flex-shrink-0 ${syncLoading ? 'animate-spin' : ''}`} />
                            <span className="hidden xs:inline">{syncLoading ? 'Syncing...' : 'Sync'}</span>
                            <span className="xs:hidden">{syncLoading ? 'Sync...' : 'Sync'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportData}
                            disabled={isExportLoading || customers.length === 0}
                            className="bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:cursor-not-allowed text-white px-3 xs:px-4 sm:px-6 py-2 xs:py-2.5 sm:py-3 rounded-lg sm:rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-2 text-xs xs:text-sm sm:text-base min-h-[40px] touch-target"
                        >
                            {isExportLoading ? (
                                <Loader2 className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 animate-spin flex-shrink-0" />
                            ) : (
                                <Download className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 flex-shrink-0" />
                            )}
                            <span className="hidden xs:inline">{isExportLoading ? 'Exporting...' : 'Export Data'}</span>
                            <span className="xs:hidden">{isExportLoading ? 'Export...' : 'Export'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowTutorialModal(true)}
                            className="bg-slate-700/60 hover:bg-slate-700/80 text-white/90 border border-slate-600/50 px-3 xs:px-4 sm:px-6 py-2 xs:py-2.5 sm:py-3 rounded-lg sm:rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-2 text-xs xs:text-sm sm:text-base min-h-[40px] touch-target"
                            aria-label="Buka panduan customers"
                        >
                            <HelpCircle className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 flex-shrink-0" />
                            <span className="hidden xs:inline">Tutorial</span>
                            <span className="xs:hidden">Bantuan</span>
                        </button>
                    </div>
                </div>

                <ResponsiveModal
                    isOpen={showTutorialModal}
                    onClose={() => setShowTutorialModal(false)}
                    title="Panduan Customers"
                    size="lg"
                    contentClassName="space-y-4"
                >
                    <div className="space-y-3 text-sm text-white/80">
                        <p>Kelola data customer dengan efektif:</p>
                        <ul className="list-disc list-inside space-y-2">
                            <li>Gunakan Search untuk mencari nama atau username.</li>
                            <li>Filter berdasarkan status (Aktif, Inactive, VIP, Blocked).</li>
                            <li>Urutkan berdasarkan Nama, Total Belanja, Total Order, atau Rating.</li>
                            <li>Klik ikon mata untuk melihat detail customer dan riwayat.</li>
                        </ul>
                        <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3">
                            <p className="text-blue-300">Tips: Sinkronisasi dari bot untuk memperbarui data terbaru.</p>
                        </div>
                    </div>
                </ResponsiveModal>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
                    <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
                        <div className="flex items-center justify-between">
                            <div className="min-w-0 flex-1">
                                <p className="text-gray-400 text-xs sm:text-sm truncate">Total Customer</p>
                                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{totalCustomers.toLocaleString()}</p>
                            </div>
                            <User className="w-6 h-6 sm:w-8 sm:h-8 text-blue-400 flex-shrink-0" />
                        </div>
                        <div className="flex items-center gap-2 mt-3 sm:mt-4">
                            {growthStats.totalGrowth >= 0 ? (
                                <>
                                    <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                                    <span className="text-green-400 text-xs sm:text-sm truncate">+{growthStats.totalGrowth.toFixed(1)}% dari bulan lalu</span>
                                </>
                            ) : (
                                <>
                                    <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                                    <span className="text-red-400 text-xs sm:text-sm truncate">{growthStats.totalGrowth.toFixed(1)}% dari bulan lalu</span>
                                </>
                            )}
                        </div>
                    </div>

                    <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
                        <div className="flex items-center justify-between">
                            <div className="min-w-0 flex-1">
                                <p className="text-gray-400 text-xs sm:text-sm truncate">Customer Aktif</p>
                                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{activeCustomers.toLocaleString()}</p>
                            </div>
                            <Crown className="w-6 h-6 sm:w-8 sm:h-8 text-green-400 flex-shrink-0" />
                        </div>
                        <div className="flex items-center gap-2 mt-3 sm:mt-4">
                            {growthStats.activeGrowth >= 0 ? (
                                <>
                                    <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                                    <span className="text-green-400 text-xs sm:text-sm truncate">+{growthStats.activeGrowth.toFixed(1)}% dari bulan lalu</span>
                                </>
                            ) : (
                                <>
                                    <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                                    <span className="text-red-400 text-xs sm:text-sm truncate">{growthStats.activeGrowth.toFixed(1)}% dari bulan lalu</span>
                                </>
                            )}
                        </div>
                    </div>

                    <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
                        <div className="flex items-center justify-between">
                            <div className="min-w-0 flex-1">
                                <p className="text-gray-400 text-xs sm:text-sm truncate">Total Revenue</p>
                                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{formatCurrency(totalRevenue)}</p>
                            </div>
                            <DollarSign className="w-6 h-6 sm:w-8 sm:h-8 text-green-400 flex-shrink-0" />
                        </div>
                        <div className="flex items-center gap-2 mt-3 sm:mt-4">
                            {growthStats.revenueGrowth >= 0 ? (
                                <>
                                    <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                                    <span className="text-green-400 text-xs sm:text-sm truncate">+{growthStats.revenueGrowth.toFixed(1)}% dari bulan lalu</span>
                                </>
                            ) : (
                                <>
                                    <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                                    <span className="text-red-400 text-xs sm:text-sm truncate">{growthStats.revenueGrowth.toFixed(1)}% dari bulan lalu</span>
                                </>
                            )}
                        </div>
                    </div>

                    <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
                        <div className="flex items-center justify-between">
                            <div className="min-w-0 flex-1">
                                <p className="text-gray-400 text-xs sm:text-sm truncate">Total Saldo</p>
                                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{formatCurrency(totalBalance)}</p>
                            </div>
                            <CreditCard className="w-6 h-6 sm:w-8 sm:h-8 text-blue-400 flex-shrink-0" />
                        </div>
                        <div className="flex items-center gap-2 mt-3 sm:mt-4">
                            <Clock className="w-3 h-3 sm:w-4 sm:h-4 text-blue-400 flex-shrink-0" />
                            <span className="text-blue-400 text-xs sm:text-sm truncate">Real-time balance</span>
                        </div>
                    </div>
                </div>

                <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
                    <div className="flex flex-col space-y-3 sm:space-y-4 lg:space-y-0 lg:flex-row lg:items-center lg:gap-4">
                        <div className="relative flex-1 order-1">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 sm:w-5 sm:h-5" />
                            <input
                                type="text"
                                placeholder="Cari customer atau username..."
                                value={searchTerm}
                                onChange={(event) => setSearchTerm(event.target.value)}
                                className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg sm:rounded-xl pl-9 sm:pl-10 pr-4 py-2.5 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm sm:text-base min-h-[40px]"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:gap-3 order-2 w-full lg:w-auto lg:flex lg:flex-row">
                            <select
                                value={statusFilter}
                                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                                className="bg-slate-800/50 border border-slate-600/50 text-white rounded-lg sm:rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs sm:text-sm min-h-[40px] w-full lg:w-auto lg:min-w-[160px]"
                                title="Filter berdasarkan status"
                                aria-label="Filter status customer"
                            >
                                {STATUS_FILTER_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={sortBy}
                                onChange={(event) => setSortBy(event.target.value as SortKey)}
                                className="bg-slate-800/50 border border-slate-600/50 text-white rounded-lg sm:rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs sm:text-sm min-h-[40px] w-full lg:w-auto lg:min-w-[180px]"
                                title="Urutkan berdasarkan"
                                aria-label="Urutkan customer"
                            >
                                {SORT_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>

                <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl border border-slate-700/50 overflow-hidden card-responsive">
                    <div className="px-4 sm:px-6 py-3 border-b border-slate-700/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <p className="text-white/70 text-xs sm:text-sm">
                            Menampilkan {rangeStart}-{rangeEnd} dari {totalFilteredCustomers} customer
                        </p>
                        <div className="flex items-center gap-2 sm:gap-3">
                            <label htmlFor="customersPageSize" className="text-xs sm:text-sm text-white/60">Tampilkan:</label>
                            <select
                                id="customersPageSize"
                                value={itemsPerPage}
                                onChange={(event) => {
                                    setItemsPerPage(Number(event.target.value))
                                    setCurrentPage(1)
                                }}
                                className="bg-slate-800 border border-slate-600 text-white rounded-lg px-2 sm:px-3 py-1.5 text-xs sm:text-sm"
                            >
                                {CUSTOMER_PAGE_SIZE_OPTIONS.map((size) => (
                                    <option key={size} value={size}>{size}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
                        <table className="w-full min-w-[320px] xs:min-w-[480px] sm:min-w-[640px] lg:min-w-[800px]">
                            <thead className="bg-slate-700/50">
                                <tr>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Customer</th>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider hidden sm:table-cell">Status</th>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Orders</th>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Total Spent</th>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider hidden lg:table-cell">Saldo</th>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider hidden xl:table-cell">Rating</th>
                                    <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-700/50">
                                {paginatedCustomers.map((customer) => (
                                    <tr key={customer.id} className="hover:bg-slate-700/30 transition-colors">
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                                            <div className="flex items-center gap-2 xs:gap-3">
                                                <div className="w-6 h-6 xs:w-8 xs:h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                                                    <User className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 text-white" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-white font-medium text-xs xs:text-sm sm:text-base truncate">{customer.full_name}</div>
                                                    <div className="text-gray-400 text-xs truncate">{customer.username ? `@${customer.username}` : `ID: ${customer.telegram_id.slice(-8)}`}</div>
                                                    <div className="text-gray-500 text-xs flex items-center gap-1 mt-1 sm:hidden">
                                                        <span className={`inline-block w-1.5 h-1.5 xs:w-2 xs:h-2 rounded-full ${STATUS_DOT_CLASS[customer.status]}`} />
                                                        <span>{getStatusLabel(customer.status)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 hidden sm:table-cell">
                                            <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium ${STATUS_BADGE_CLASS[customer.status]}`}>
                                                {getStatusIcon(customer.status)}
                                                <span className="hidden md:inline">{getStatusLabel(customer.status)}</span>
                                            </span>
                                        </td>
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                                            <div className="text-white font-medium text-xs xs:text-sm sm:text-base">{customer.total_orders}</div>
                                            <div className="text-gray-400 text-xs hidden sm:block">Avg: {formatCurrency(customer.averageOrderValue)}</div>
                                        </td>
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                                            <div className="text-white font-medium text-xs xs:text-sm sm:text-base">{formatCurrency(customer.total_spent)}</div>
                                        </td>
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 hidden lg:table-cell">
                                            <div className="space-y-1">
                                                {loadingBalances[customer.telegram_user_id] ? (
                                                    <div className="flex items-center gap-1">
                                                        <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
                                                        <span className="text-gray-400 text-xs">Loading...</span>
                                                    </div>
                                                ) : (
                                                    <div className="text-white font-medium text-sm">{formatCurrency(balanceData[customer.telegram_user_id]?.balance ?? toNumber(customer.balance))}</div>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 hidden xl:table-cell">
                                            <div className="flex items-center gap-1">
                                                <Star className="w-3 h-3 sm:w-4 sm:h-4 text-yellow-400 fill-current" />
                                                <span className="text-white text-sm">{getCustomerRating(customer).toFixed(1)}</span>
                                            </div>
                                        </td>
                                        <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                                            <div className="flex items-center gap-1 relative" data-actions-menu="true">
                                                <button
                                                    type="button"
                                                    onClick={() => handleViewCustomer(customer)}
                                                    className="p-1 xs:p-1.5 sm:p-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-md sm:rounded-lg transition-all duration-300 touch-target"
                                                    title="Lihat detail customer"
                                                >
                                                    <Eye className="w-3 h-3 xs:w-4 xs:h-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSendMessage(customer)}
                                                    className="p-1 xs:p-1.5 sm:p-2 bg-green-500/20 hover:bg-green-500/30 text-green-400 rounded-md sm:rounded-lg transition-all duration-300 hidden sm:block touch-target"
                                                    title="Kirim pesan"
                                                >
                                                    <MessageCircle className="w-3 h-3 xs:w-4 xs:h-4" />
                                                </button>
                                                <div className="relative" data-actions-menu="true">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleMoreActions(customer.id)}
                                                        className="p-1 xs:p-1.5 sm:p-2 bg-gray-500/20 hover:bg-gray-500/30 text-gray-400 rounded-md sm:rounded-lg transition-all duration-300 touch-target"
                                                        title="Menu lainnya"
                                                    >
                                                        <MoreVertical className="w-3 h-3 xs:w-4 xs:h-4" />
                                                    </button>

                                                    {showMoreActions[customer.id] && (
                                                        <div className="absolute right-0 top-full mt-2 w-40 xs:w-48 bg-slate-800 border border-slate-600 rounded-lg shadow-lg z-50" data-actions-menu="true">
                                                            <div className="py-2">
                                                                <button
                                                                    onClick={() => {
                                                                        handleSendMessage(customer)
                                                                        setShowMoreActions({})
                                                                    }}
                                                                    className="w-full px-3 xs:px-4 py-2 text-left text-xs xs:text-sm text-gray-300 hover:bg-slate-700/50 flex items-center gap-2 sm:hidden"
                                                                    type="button"
                                                                >
                                                                    <MessageCircle className="w-3 h-3 xs:w-4 xs:h-4" />
                                                                    <span className="truncate">Kirim Pesan</span>
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        handleEditCustomer(customer)
                                                                        setShowMoreActions({})
                                                                    }}
                                                                    className="w-full px-3 xs:px-4 py-2 text-left text-xs xs:text-sm text-gray-300 hover:bg-slate-700/50 flex items-center gap-2"
                                                                    type="button"
                                                                >
                                                                    <Edit3 className="w-3 h-3 xs:w-4 xs:h-4" />
                                                                    <span className="truncate">Edit Customer</span>
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        void handleBlockCustomer(customer)
                                                                        setShowMoreActions({})
                                                                    }}
                                                                    className="w-full px-3 xs:px-4 py-2 text-left text-xs xs:text-sm text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                                                                    type="button"
                                                                >
                                                                    {customer.status === 'blocked' ? (
                                                                        <>
                                                                            <Check className="w-3 h-3 xs:w-4 xs:h-4" />
                                                                            <span className="truncate">Unblock Customer</span>
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <X className="w-3 h-3 xs:w-4 xs:h-4" />
                                                                            <span className="truncate">Block Customer</span>
                                                                        </>
                                                                    )}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {totalFilteredCustomers > 0 && (
                        <div className="px-4 sm:px-6 py-3 border-t border-slate-700/50 flex items-center justify-between">
                            <button
                                type="button"
                                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                                disabled={currentPage === 1}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm"
                            >
                                <ChevronLeft className="w-4 h-4" />
                                <span>Sebelumnya</span>
                            </button>

                            <span className="text-xs sm:text-sm text-white/70">{currentPage} / {totalPages}</span>

                            <button
                                type="button"
                                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                                disabled={currentPage === totalPages}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm"
                            >
                                <span>Berikutnya</span>
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    )}
                </div>

                <CustomerDetailModal
                    customer={selectedCustomer}
                    isOpen={isDetailModalOpen}
                    onClose={() => setIsDetailModalOpen(false)}
                    onSendMessage={(customer) => {
                        setIsDetailModalOpen(false)
                        handleSendMessage(customer)
                    }}
                    onEditCustomer={(customer) => {
                        setIsDetailModalOpen(false)
                        handleEditCustomer(customer)
                    }}
                    balanceData={selectedCustomer ? balanceData[selectedCustomer.telegram_user_id] : undefined}
                    loadingBalance={selectedCustomer ? loadingBalances[selectedCustomer.telegram_user_id] : false}
                />

                <SendMessageModal
                    customer={selectedCustomer}
                    isOpen={isMessageModalOpen}
                    onClose={() => setIsMessageModalOpen(false)}
                    onSend={async (message: string) => {
                        if (!selectedCustomer) {
                            return
                        }

                        setMessageSending(true)
                        try {
                            const { data: bot } = await supabase
                                .from('bots')
                                .select('telegram_token')
                                .eq('id', selectedCustomer.bot_id)
                                .single()

                            const botToken = (bot as BotTokenRow | null)?.telegram_token
                            if (!botToken) {
                                toast.error('Bot tidak ditemukan untuk customer ini')
                                return
                            }

                            await sendMessageMutation.mutateAsync({
                                customer_id: selectedCustomer.id,
                                message: message.trim(),
                                bot_token: botToken,
                            })

                            setIsMessageModalOpen(false)
                        } catch (sendError) {
                            toast.error('Gagal kirim pesan', {
                                description: formatErrorMessage(sendError),
                            })
                        } finally {
                            setMessageSending(false)
                        }
                    }}
                    sending={messageSending}
                />

                <ResponsiveModal
                    isOpen={isEditModalOpen}
                    onClose={() => setIsEditModalOpen(false)}
                    title={`Edit Customer - ${selectedCustomer?.full_name}`}
                    size="lg"
                >
                    <div className="space-y-6">
                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold text-white">Informasi Personal</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Nama Depan</label>
                                    <input
                                        type="text"
                                        value={editForm.first_name}
                                        onChange={(event) => setEditForm((previous) => ({ ...previous, first_name: event.target.value }))}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder="Nama depan customer"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Nama Belakang</label>
                                    <input
                                        type="text"
                                        value={editForm.last_name}
                                        onChange={(event) => setEditForm((previous) => ({ ...previous, last_name: event.target.value }))}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder="Nama belakang customer"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Username Telegram</label>
                                    <input
                                        type="text"
                                        value={editForm.username}
                                        onChange={(event) => setEditForm((previous) => ({ ...previous, username: event.target.value }))}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder="@username"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Nomor Telepon</label>
                                    <input
                                        type="tel"
                                        value={editForm.phone}
                                        onChange={(event) => setEditForm((previous) => ({ ...previous, phone: event.target.value }))}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder="+62xxx"
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Email</label>
                                    <input
                                        type="email"
                                        value={editForm.email}
                                        onChange={(event) => setEditForm((previous) => ({ ...previous, email: event.target.value }))}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        placeholder="email@example.com"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold text-white">Pengaturan Akun</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Status</label>
                                    <select
                                        value={editForm.status}
                                        onChange={(event) => setEditForm((previous) => ({ ...previous, status: event.target.value as CustomerStatus }))}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                    >
                                        <option value="active">Aktif</option>
                                        <option value="inactive">Tidak Aktif</option>
                                        <option value="blocked">Diblokir</option>
                                    </select>
                                </div>
                                {editForm.status === 'blocked' && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-2">Alasan Diblokir</label>
                                        <input
                                            type="text"
                                            value={editForm.block_reason}
                                            onChange={(event) => setEditForm((previous) => ({ ...previous, block_reason: event.target.value }))}
                                            className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                            placeholder="Contoh: Spam, Pelanggaran aturan, dll"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">Catatan</label>
                            <textarea
                                value={editForm.notes}
                                onChange={(event) => setEditForm((previous) => ({ ...previous, notes: event.target.value }))}
                                rows={3}
                                className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                                placeholder="Catatan internal tentang customer ini..."
                            />
                        </div>

                        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
                            <p className="text-yellow-500 text-sm">Perubahan akan langsung tersimpan ke database. Pastikan data sudah benar.</p>
                        </div>

                        <div className="flex gap-3 pt-4 border-t border-slate-700">
                            <button
                                onClick={() => setIsEditModalOpen(false)}
                                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
                                type="button"
                            >
                                Batal
                            </button>
                            <button
                                onClick={submitEdit}
                                disabled={editLoading}
                                className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                                type="button"
                            >
                                {editLoading ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Menyimpan...</span>
                                    </>
                                ) : (
                                    <span>Simpan Perubahan</span>
                                )}
                            </button>
                        </div>
                    </div>
                </ResponsiveModal>

                <ResponsiveModal
                    isOpen={isBlockReasonModalOpen}
                    onClose={() => setIsBlockReasonModalOpen(false)}
                    title="Blokir Customer"
                    size="md"
                >
                    <div className="space-y-4">
                        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
                            <p className="text-red-400 text-sm">
                                Anda akan memblokir <strong>{customerToBlock?.full_name}</strong>
                            </p>
                            <p className="text-gray-400 text-xs mt-2">Customer tidak akan bisa menggunakan bot sampai diaktifkan kembali.</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Alasan Memblokir <span className="text-red-400">*</span>
                            </label>
                            <textarea
                                value={blockReasonInput}
                                onChange={(event) => setBlockReasonInput(event.target.value)}
                                rows={3}
                                className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
                                placeholder="Contoh: Spam berulang, Pelanggaran aturan, Penyalahgunaan bot, dll"
                                required
                            />
                            <p className="text-gray-500 text-xs mt-1">Alasan ini akan dikirim ke customer via notifikasi Telegram</p>
                        </div>

                        <div className="flex gap-3 pt-4 border-t border-slate-700">
                            <button
                                onClick={() => setIsBlockReasonModalOpen(false)}
                                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
                                type="button"
                            >
                                Batal
                            </button>
                            <button
                                onClick={async () => {
                                    if (!blockReasonInput.trim()) {
                                        toast.error('Alasan blokir harus diisi')
                                        return
                                    }
                                    if (customerToBlock) {
                                        setIsBlockReasonModalOpen(false)
                                        await processBlockUnblock(customerToBlock, 'blocked', blockReasonInput)
                                    }
                                }}
                                className="flex-1 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                                type="button"
                            >
                                <X className="w-4 h-4" />
                                <span>Blokir Customer</span>
                            </button>
                        </div>
                    </div>
                </ResponsiveModal>
            </div>
        </div>
    )
}