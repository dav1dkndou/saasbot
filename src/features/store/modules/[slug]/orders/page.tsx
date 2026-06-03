'use client'

import { use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    CheckCircle,
    Clock,
    Copy,
    CreditCard,
    Eye,
    EyeOff,
    Package,
    ShoppingBag,
    TrendingUp,
    Wallet,
    XCircle,
    type LucideIcon
} from 'lucide-react'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import { getOrders, getStorefrontData, type CustomerData, type OrderData as Order, type OrdersResponse, type PaginationData } from '@/features/store/api/storefrontApi'

interface StoreData {
    name: string
    username: string
    logo_url: string
    telegram_link: string
}

type OrderStatusBadge = {
    color: string
    icon: LucideIcon
    label: string
}

type PaymentStatusBadge = {
    color: string
    label: string
}

const ORDER_STATUS_CONFIG: Record<string, OrderStatusBadge> = {
    pending: { color: 'bg-yellow-500/20 text-yellow-400', icon: Clock, label: 'Pending' },
    confirmed: { color: 'bg-blue-500/20 text-blue-400', icon: CheckCircle, label: 'Dikonfirmasi' },
    processing: { color: 'bg-blue-500/20 text-blue-400', icon: Package, label: 'Diproses' },
    shipped: { color: 'bg-purple-500/20 text-purple-400', icon: Package, label: 'Dikirim' },
    delivered: { color: 'bg-green-500/20 text-green-400', icon: CheckCircle, label: 'Selesai' },
    cancelled: { color: 'bg-red-500/20 text-red-400', icon: XCircle, label: 'Dibatalkan' }
}

const PAYMENT_STATUS_CONFIG: Record<string, PaymentStatusBadge> = {
    pending: { color: 'bg-yellow-500/20 text-yellow-400', label: 'Menunggu' },
    paid: { color: 'bg-green-500/20 text-green-400', label: 'Lunas' },
    confirmed: { color: 'bg-green-500/20 text-green-400', label: 'Terkonfirmasi' },
    failed: { color: 'bg-red-500/20 text-red-400', label: 'Gagal' },
    refunded: { color: 'bg-gray-500/20 text-gray-400', label: 'Dikembalikan' }
}

const COPY_TIMEOUT_MS = 2000

function formatPrice(price: number): string {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(price)
}

function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleDateString('id-ID', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    })
}

function isRequiresAuth(result: OrdersResponse): boolean {
    const value = result.requiresAuth
    return typeof value === 'boolean' && value
}

function getStatusBadge(status: string): ReactNode {
    const config = ORDER_STATUS_CONFIG[status] || ORDER_STATUS_CONFIG.pending
    const Icon = config.icon

    return (
        <span className={`inline-flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-semibold ${config.color}`}>
            <Icon className="w-3 h-3" />
            <span>{config.label}</span>
        </span>
    )
}

function getPaymentStatusBadge(status: string): ReactNode {
    const config = PAYMENT_STATUS_CONFIG[status] || PAYMENT_STATUS_CONFIG.pending

    return <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold ${config.color}`}>{config.label}</span>
}

export default function OrdersPage({ params }: { params: Promise<{ slug: string }> }) {
    const resolvedParams = use(params)
    const router = useRouter()

    const [loading, setLoading] = useState(true)
    const [orders, setOrders] = useState<Order[]>([])
    const [customer, setCustomer] = useState<CustomerData | null>(null)
    const [storeData, setStoreData] = useState<StoreData | null>(null)
    const [pagination, setPagination] = useState<PaginationData | null>(null)
    const [currentPage, setCurrentPage] = useState(1)
    const [pageLimit, setPageLimit] = useState(2)
    const [error, setError] = useState<string | null>(null)
    const [visiblePasswords, setVisiblePasswords] = useState<Set<string>>(new Set())
    const [copiedText, setCopiedText] = useState<string | null>(null)

    const fetchStoreData = useCallback(async () => {
        try {
            const result = await getStorefrontData(resolvedParams.slug)
            if (!result.success) {
                return
            }

            setStoreData({
                name: result.store.name,
                username: result.bot.username,
                logo_url: result.store.logo_url,
                telegram_link: result.bot.telegram_link
            })
        } catch {
            setStoreData(null)
        }
    }, [resolvedParams.slug])

    const fetchOrders = useCallback(
        async (page = 1) => {
            try {
                setLoading(true)
                setError(null)

                const result = await getOrders(resolvedParams.slug, page, pageLimit)
                if (isRequiresAuth(result)) {
                    router.push(`/store/${resolvedParams.slug}/login`)
                    return
                }

                if (!result.success) {
                    throw new Error(result.error || 'Failed to load order history')
                }

                setOrders(result.orders || [])
                setCustomer(result.customer || null)
                setPagination(result.pagination || null)
            } catch (requestError) {
                const parsedError = requestError as {
                    response?: { status?: number; data?: { requiresAuth?: boolean } }
                    message?: string
                }

                if (parsedError.response?.status === 401 || parsedError.response?.data?.requiresAuth) {
                    router.push(`/store/${resolvedParams.slug}/login`)
                    return
                }

                setError(parsedError.message || 'Failed to load order history')
            } finally {
                setLoading(false)
            }
        },
        [pageLimit, resolvedParams.slug, router]
    )

    useEffect(() => {
        fetchStoreData()
    }, [fetchStoreData])

    useEffect(() => {
        fetchOrders(currentPage)
    }, [currentPage, fetchOrders])

    const handlePageChange = (newPage: number) => {
        setCurrentPage(newPage)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    const handleLimitChange = (newLimit: number) => {
        setPageLimit(newLimit)
        setCurrentPage(1)
    }

    const togglePasswordVisibility = (accountId: string) => {
        setVisiblePasswords((current) => {
            const next = new Set(current)
            if (next.has(accountId)) {
                next.delete(accountId)
            } else {
                next.add(accountId)
            }
            return next
        })
    }

    const copyToClipboard = async (text: string, label: string) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopiedText(label)
            setTimeout(() => setCopiedText(null), COPY_TIMEOUT_MS)
        } catch {
            setCopiedText(null)
        }
    }

    const pageStart = useMemo(() => (currentPage - 1) * pageLimit + 1, [currentPage, pageLimit])
    const pageEnd = useMemo(() => (pagination ? Math.min(currentPage * pageLimit, pagination.total) : 0), [currentPage, pageLimit, pagination])

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <p className="text-slate-300">Memuat riwayat transaksi...</p>
                </div>
            </div>
        )
    }

    return (
        <StorefrontLayout
            slug={resolvedParams.slug}
            storeName={storeData?.name || 'Store'}
            storeUsername={storeData?.username || ''}
            storeLogo={storeData?.logo_url}
            telegramLink={storeData?.telegram_link}
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-white mb-2">Riwayat Transaksi</h1>
                    {customer && <p className="text-slate-400">Hai, {customer.first_name}! Berikut adalah riwayat transaksi Anda.</p>}
                </div>

                {customer && (
                    <div className="grid grid-cols-3 gap-3 mb-6">
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-4">
                            <div className="flex items-center gap-2 mb-1">
                                <Wallet className="w-4 h-4 text-blue-400" />
                                <p className="text-xs text-slate-400">Saldo</p>
                            </div>
                            <p className="text-lg font-bold text-white">{formatPrice(customer.balance)}</p>
                        </div>
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-4">
                            <div className="flex items-center gap-2 mb-1">
                                <ShoppingBag className="w-4 h-4 text-green-400" />
                                <p className="text-xs text-slate-400">Total Pesanan</p>
                            </div>
                            <p className="text-lg font-bold text-white">{customer.total_orders}</p>
                        </div>
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-4">
                            <div className="flex items-center gap-2 mb-1">
                                <TrendingUp className="w-4 h-4 text-purple-400" />
                                <p className="text-xs text-slate-400">Total Belanja</p>
                            </div>
                            <p className="text-lg font-bold text-white">{formatPrice(customer.total_spent)}</p>
                        </div>
                    </div>
                )}

                {pagination && (
                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-4 mb-6">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between space-y-4 sm:space-y-0">
                            <div className="flex items-center space-x-3">
                                <span className="text-sm text-slate-400">Tampilkan:</span>
                                <select
                                    value={pageLimit}
                                    onChange={(event) => handleLimitChange(Number(event.target.value))}
                                    className="bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value={2}>2 per halaman</option>
                                    <option value={10}>10 per halaman</option>
                                    <option value={25}>25 per halaman</option>
                                    <option value={50}>50 per halaman</option>
                                </select>
                            </div>

                            <div className="text-sm text-slate-400">
                                Menampilkan {pageStart} - {pageEnd} dari {pagination.total} transaksi
                            </div>
                        </div>
                    </div>
                )}

                {error ? (
                    <div className="text-center py-16 bg-slate-800/30 backdrop-blur-sm border border-slate-700 rounded-lg">
                        <XCircle className="w-16 h-16 text-red-400 mx-auto mb-4" />
                        <h3 className="text-xl font-semibold text-white mb-2">Terjadi Kesalahan</h3>
                        <p className="text-slate-400">{error}</p>
                    </div>
                ) : orders.length === 0 ? (
                    <div className="text-center py-16 bg-slate-800/30 backdrop-blur-sm border border-slate-700 rounded-lg">
                        <ShoppingBag className="w-16 h-16 text-slate-600 mx-auto mb-4" />
                        <h3 className="text-xl font-semibold text-slate-400 mb-2">Belum Ada Transaksi</h3>
                        <p className="text-slate-500 mb-6">Anda belum melakukan pembelian</p>
                        <Link
                            href={`/store/${resolvedParams.slug}`}
                            className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                        >
                            Mulai Belanja
                        </Link>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {orders.map((order) => (
                            <div
                                key={order.id}
                                className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl overflow-hidden hover:border-slate-600 transition-colors"
                            >
                                <div className="p-4 bg-slate-900/30">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 mb-2">
                                                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                                                <span className="text-xs text-slate-400">{formatDate(order.created_at)}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs text-slate-500">ID:</span>
                                                <code className="text-xs font-mono text-slate-300">{order.id.substring(0, 8)}</code>
                                                {order.payment_method && (
                                                    <>
                                                        <span className="text-slate-600">•</span>
                                                        <CreditCard className="w-3 h-3 text-slate-500" />
                                                        <span className="text-xs text-slate-400">{order.payment_method.toUpperCase()}</span>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-lg font-bold text-blue-400 mb-1">{formatPrice(order.total_amount)}</p>
                                            <div className="flex items-center gap-1 justify-end">
                                                {getStatusBadge(order.status)}
                                                {getPaymentStatusBadge(order.payment_status)}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-4 border-b border-slate-700/50">
                                    <div className="space-y-2">
                                        {order.items.map((item) => (
                                            <div key={item.id} className="flex items-center justify-between gap-3 text-sm">
                                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                                    <Package className="w-4 h-4 text-slate-500 shrink-0" />
                                                    <div className="min-w-0">
                                                        <p className="text-slate-200 font-medium truncate">{item.product_name}</p>
                                                        {item.variant_name && <p className="text-xs text-slate-500">{item.variant_name}</p>}
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className="text-slate-300 font-medium">
                                                        {item.quantity}x {formatPrice(item.price)}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {order.accounts && order.accounts.length > 0 && (
                                    <div className="p-4 bg-green-900/10 border-t border-green-500/20">
                                        <div className="flex items-center gap-2 mb-3">
                                            <div className="w-6 h-6 rounded-full bg-green-500/20 flex items-center justify-center">
                                                <Package className="w-3 h-3 text-green-400" />
                                            </div>
                                            <span className="text-sm font-semibold text-green-300">Akun Digital ({order.accounts.length})</span>
                                        </div>
                                        <div className="space-y-3">
                                            {order.accounts.map((account, index) => (
                                                <div
                                                    key={account.id}
                                                    className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 hover:border-green-500/30 transition-colors"
                                                >
                                                    {account.error ? (
                                                        <div className="flex items-center gap-2 text-red-400 text-sm">
                                                            <XCircle className="w-4 h-4" />
                                                            <span>Gagal memuat akun #{index + 1}</span>
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2">
                                                            <div className="flex items-center gap-2 text-xs">
                                                                <span className="text-slate-500 shrink-0">Email:</span>
                                                                <code className="flex-1 text-green-300 font-mono truncate">{account.email || 'N/A'}</code>
                                                                <button
                                                                    onClick={() => copyToClipboard(account.email, `email-${account.id}`)}
                                                                    className="p-1.5 hover:bg-slate-700 rounded transition-colors shrink-0"
                                                                    title="Copy"
                                                                >
                                                                    <Copy
                                                                        className={`w-3 h-3 ${copiedText === `email-${account.id}` ? 'text-green-400' : 'text-slate-400'}`}
                                                                    />
                                                                </button>
                                                            </div>

                                                            <div className="flex items-center gap-2 text-xs">
                                                                <span className="text-slate-500 shrink-0">Password:</span>
                                                                <code className="flex-1 text-blue-300 font-mono truncate">
                                                                    {visiblePasswords.has(account.id) ? account.password || 'N/A' : '••••••••••••'}
                                                                </code>
                                                                <button
                                                                    onClick={() => togglePasswordVisibility(account.id)}
                                                                    className="p-1.5 hover:bg-slate-700 rounded transition-colors shrink-0"
                                                                    title="Toggle"
                                                                >
                                                                    {visiblePasswords.has(account.id) ? (
                                                                        <EyeOff className="w-3 h-3 text-slate-400" />
                                                                    ) : (
                                                                        <Eye className="w-3 h-3 text-slate-400" />
                                                                    )}
                                                                </button>
                                                                <button
                                                                    onClick={() => copyToClipboard(account.password, `password-${account.id}`)}
                                                                    className="p-1.5 hover:bg-slate-700 rounded transition-colors shrink-0"
                                                                    title="Copy"
                                                                >
                                                                    <Copy
                                                                        className={`w-3 h-3 ${copiedText === `password-${account.id}` ? 'text-green-400' : 'text-slate-400'
                                                                            }`}
                                                                    />
                                                                </button>
                                                            </div>

                                                            {(account.used_at || account.expired_date) && (
                                                                <div className="flex items-center gap-3 pt-2 border-t border-slate-700/50 text-xs text-slate-400">
                                                                    {account.used_at && <span>{formatDate(account.used_at)}</span>}
                                                                    {account.expired_date && (
                                                                        <>
                                                                            <span className="text-slate-600">•</span>
                                                                            <span className="text-yellow-400">Berlaku hingga {formatDate(account.expired_date)}</span>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {order.accounts && order.accounts.length === 0 && (
                                    <div className="p-4 bg-slate-900/20 border-t border-slate-700">
                                        <p className="text-sm text-slate-500 text-center">Pesanan ini tidak memiliki akun digital</p>
                                    </div>
                                )}

                                {!order.accounts && (
                                    <div className="p-4 bg-yellow-900/20 border-t border-yellow-500/20">
                                        <p className="text-sm text-yellow-400 text-center">Data akun digital tidak tersedia - mungkin belum diproses</p>
                                    </div>
                                )}

                                {order.notes && (
                                    <div className="p-4 bg-slate-900/20 border-t border-slate-700/50">
                                        <p className="text-xs text-slate-400">
                                            <span className="font-medium text-slate-300">Catatan:</span> {order.notes}
                                        </p>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {pagination && pagination.total_pages > 1 && (
                    <div className="mt-8 bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-4">
                        <div className="flex flex-col sm:flex-row items-center justify-between space-y-4 sm:space-y-0">
                            <button
                                onClick={() => handlePageChange(currentPage - 1)}
                                disabled={currentPage === 1}
                                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${currentPage === 1
                                        ? 'bg-slate-700/50 text-slate-500 cursor-not-allowed'
                                        : 'bg-slate-700 text-white hover:bg-slate-600 border border-slate-600'
                                    }`}
                            >
                                Sebelumnya
                            </button>

                            <div className="flex items-center space-x-1">
                                {pagination.total_pages <= 7 ? (
                                    Array.from({ length: pagination.total_pages }, (_, index) => index + 1).map((page) => (
                                        <button
                                            key={page}
                                            onClick={() => handlePageChange(page)}
                                            className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${currentPage === page
                                                    ? 'bg-blue-600 text-white'
                                                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600'
                                                }`}
                                        >
                                            {page}
                                        </button>
                                    ))
                                ) : (
                                    <>
                                        {currentPage > 3 && (
                                            <>
                                                <button
                                                    onClick={() => handlePageChange(1)}
                                                    className="px-3 py-2 rounded-lg text-sm font-medium bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600"
                                                >
                                                    1
                                                </button>
                                                {currentPage > 4 && <span className="text-slate-500">...</span>}
                                            </>
                                        )}

                                        {Array.from({ length: Math.min(5, pagination.total_pages) }, (_, index) => {
                                            let page = currentPage - 2 + index

                                            if (currentPage <= 3) {
                                                page = index + 1
                                            } else if (currentPage >= pagination.total_pages - 2) {
                                                page = pagination.total_pages - 4 + index
                                            }

                                            if (page < 1 || page > pagination.total_pages) {
                                                return null
                                            }

                                            return (
                                                <button
                                                    key={`page-${page}`}
                                                    onClick={() => handlePageChange(page)}
                                                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${currentPage === page
                                                            ? 'bg-blue-600 text-white'
                                                            : 'bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600'
                                                        }`}
                                                >
                                                    {page}
                                                </button>
                                            )
                                        }).filter(Boolean)}

                                        {currentPage < pagination.total_pages - 2 && (
                                            <>
                                                {currentPage < pagination.total_pages - 3 && <span className="text-slate-500">...</span>}
                                                <button
                                                    onClick={() => handlePageChange(pagination.total_pages)}
                                                    className="px-3 py-2 rounded-lg text-sm font-medium bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600"
                                                >
                                                    {pagination.total_pages}
                                                </button>
                                            </>
                                        )}
                                    </>
                                )}
                            </div>

                            <button
                                onClick={() => handlePageChange(currentPage + 1)}
                                disabled={currentPage === pagination.total_pages}
                                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${currentPage === pagination.total_pages
                                        ? 'bg-slate-700/50 text-slate-500 cursor-not-allowed'
                                        : 'bg-slate-700 text-white hover:bg-slate-600 border border-slate-600'
                                    }`}
                            >
                                Selanjutnya
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </StorefrontLayout>
    )
}
