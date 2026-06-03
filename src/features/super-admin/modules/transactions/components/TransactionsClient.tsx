'use client'

import { useEffect, useState } from 'react'
import {
    AlertCircle,
    CheckCircle,
    ChevronLeft,
    ChevronRight,
    Clock,
    Copy,
    CreditCard,
    DollarSign,
    Download,
    ExternalLink,
    Eye,
    Loader2,
    MoreVertical,
    Package,
    RefreshCw,
    Search,
    User,
    X,
    XCircle
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { withAppBasePath } from '@/lib/url-utils'
import { useSuperAdminTransactions } from '../../../hooks/useSuperAdminTransactions'
import { Transaction } from '../../../types'

export function TransactionsClient() {
    const [searchTerm, setSearchTerm] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [filterStatus, setFilterStatus] = useState('all')
    const [filterPayment, setFilterPayment] = useState('all')
    const [dateRange, setDateRange] = useState('30d')
    const [currentPage, setCurrentPage] = useState(1)
    const [itemsPerPage, setItemsPerPage] = useState(25)
    const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)
    const [showDetailModal, setShowDetailModal] = useState(false)
    const [openDropdownId, setOpenDropdownId] = useState<string | null>(null)

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm)
        }, 350)

        return () => clearTimeout(timer)
    }, [searchTerm])

    const { data, transactions, isLoading: loading, error, refetch } = useSuperAdminTransactions({
        page: currentPage,
        limit: itemsPerPage,
        status: filterStatus,
        search: debouncedSearch || undefined,
        payment_method: filterPayment,
        date_range: dateRange
    })

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'completed':
                return <CheckCircle className="w-4 h-4 text-green-400" />
            case 'pending':
                return <Clock className="w-4 h-4 text-yellow-400" />
            case 'failed':
                return <XCircle className="w-4 h-4 text-red-400" />
            case 'cancelled':
                return <AlertCircle className="w-4 h-4 text-gray-400" />
        }

        return <Clock className="w-4 h-4 text-gray-400" />
    }

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'completed':
                return 'bg-green-500/20 text-green-300 border-green-500/30'
            case 'pending':
                return 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30'
            case 'failed':
                return 'bg-red-500/20 text-red-300 border-red-500/30'
            case 'cancelled':
                return 'bg-gray-500/20 text-gray-300 border-gray-500/30'
            default:
                return 'bg-gray-500/20 text-gray-300 border-gray-500/30'
        }
    }

    const getStatusText = (status: string) => {
        switch (status) {
            case 'completed':
                return 'Selesai'
            case 'pending':
                return 'Pending'
            case 'failed':
                return 'Gagal'
            case 'cancelled':
                return 'Dibatalkan'
            default:
                return status
        }
    }

    const statuses = ['all', ...data.facets.statuses]
    const paymentMethods = ['all', ...data.facets.payment_methods]

    const handleViewDetail = (transaction: Transaction) => {
        setSelectedTransaction(transaction)
        setShowDetailModal(true)
        setOpenDropdownId(null)
    }

    const handleExternalLink = async (transaction: Transaction) => {
        try {
            const externalUrl = withAppBasePath(`/orders/${transaction.order_id}`)
            window.open(externalUrl, '_blank')
        } catch (linkError) {
            console.error('Error opening external link:', linkError)
        } finally {
            setOpenDropdownId(null)
        }
    }

    const handleCopyTransactionId = async (transactionId: string) => {
        try {
            await navigator.clipboard.writeText(transactionId)
        } catch (copyError) {
            console.error('Error copying to clipboard:', copyError)
        }
        setOpenDropdownId(null)
    }

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (openDropdownId && !(event.target as Element).closest('.dropdown-container')) {
                setOpenDropdownId(null)
            }
        }

        document.addEventListener('click', handleClickOutside)
        return () => document.removeEventListener('click', handleClickOutside)
    }, [openDropdownId])

    const totalPages = data.pagination.total_pages
    const totalTransactions = data.summary.total_transactions
    const totalRevenue = data.summary.total_revenue
    const completedTransactions = data.summary.completed_transactions
    const pendingTransactions = data.summary.pending_transactions
    const startIndex = totalTransactions === 0 ? 0 : (data.pagination.page - 1) * data.pagination.limit + 1
    const endIndex = Math.min(data.pagination.page * data.pagination.limit, totalTransactions)

    const handleExportCSV = async () => {
        const exportParams = new URLSearchParams({
            status: filterStatus,
            search: debouncedSearch,
            payment_method: filterPayment,
            date_range: dateRange
        })

        try {
            const response = await fetch(withAppBasePath(`/api/super-admin/transactions/export?${exportParams.toString()}`))
            if (!response.ok) {
                throw new Error(`Export failed with status ${response.status}`)
            }

            const blob = await response.blob()
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = `super-admin-transactions-${new Date().toISOString().split('T')[0]}.csv`
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            URL.revokeObjectURL(url)
        } catch (exportError) {
            console.error('CSV export failed:', exportError)
            alert('Failed to export transactions. Please try again.')
        }
    }

    return (
        <div className="space-y-6 sm:space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-0">
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-white">Transactions Management</h1>
                    <p className="text-gray-400 mt-1 text-sm sm:text-base">Monitor semua transaksi di platform</p>
                </div>
                <button
                    type="button"
                    onClick={handleExportCSV}
                    className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm sm:text-base w-fit"
                >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">Export CSV</span>
                    <span className="sm:hidden">Export</span>
                </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 sm:p-6">
                    <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                            <p className="text-gray-400 text-xs sm:text-sm">Total Revenue</p>
                            <p className="text-lg sm:text-2xl font-bold text-white truncate">{formatCurrency(totalRevenue)}</p>
                        </div>
                        <div className="p-2 sm:p-3 bg-green-500/20 rounded-xl flex-shrink-0">
                            <DollarSign className="w-5 h-5 sm:w-6 sm:h-6 text-green-400" />
                        </div>
                    </div>
                </div>

                <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 sm:p-6">
                    <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                            <p className="text-gray-400 text-xs sm:text-sm">Total Transactions</p>
                            <p className="text-lg sm:text-2xl font-bold text-white">{totalTransactions.toLocaleString()}</p>
                        </div>
                        <div className="p-2 sm:p-3 bg-blue-500/20 rounded-xl flex-shrink-0">
                            <CreditCard className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" />
                        </div>
                    </div>
                </div>

                <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 sm:p-6">
                    <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                            <p className="text-gray-400 text-xs sm:text-sm">Completed</p>
                            <p className="text-lg sm:text-2xl font-bold text-white">{completedTransactions.toLocaleString()}</p>
                        </div>
                        <div className="p-2 sm:p-3 bg-green-500/20 rounded-xl flex-shrink-0">
                            <CheckCircle className="w-5 h-5 sm:w-6 sm:h-6 text-green-400" />
                        </div>
                    </div>
                </div>

                <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 sm:p-6">
                    <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                            <p className="text-gray-400 text-xs sm:text-sm">Pending</p>
                            <p className="text-lg sm:text-2xl font-bold text-white">{pendingTransactions.toLocaleString()}</p>
                        </div>
                        <div className="p-2 sm:p-3 bg-yellow-500/20 rounded-xl flex-shrink-0">
                            <Clock className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-400" />
                        </div>
                    </div>
                </div>
            </div>

            <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 sm:p-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4 items-end">
                    <div className="relative sm:col-span-2 lg:col-span-2">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Cari customer, email, order ID..."
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value)
                                setCurrentPage(1)
                            }}
                            className="w-full pl-10 pr-4 py-2 bg-slate-900/70 border border-slate-700 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        />
                    </div>

                    <select
                        value={filterStatus}
                        onChange={(e) => {
                            setFilterStatus(e.target.value)
                            setCurrentPage(1)
                        }}
                        className="w-full px-3 py-2 bg-slate-900/70 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        title="Filter by status"
                    >
                        <option value="all">Semua Status</option>
                        {statuses.slice(1).map(status => (
                            <option key={status} value={status}>
                                {getStatusText(status)}
                            </option>
                        ))}
                    </select>

                    <select
                        value={filterPayment}
                        onChange={(e) => {
                            setFilterPayment(e.target.value)
                            setCurrentPage(1)
                        }}
                        className="w-full px-3 py-2 bg-slate-900/70 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        title="Filter by payment method"
                    >
                        <option value="all">Semua Metode</option>
                        {paymentMethods.slice(1).map(method => (
                            <option key={method} value={method}>
                                {method}
                            </option>
                        ))}
                    </select>

                    <select
                        value={dateRange}
                        onChange={(e) => {
                            setDateRange(e.target.value)
                            setCurrentPage(1)
                        }}
                        className="w-full px-3 py-2 bg-slate-900/70 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        title="Filter by date range"
                    >
                        <option value="all">Semua Waktu</option>
                        <option value="today">Hari Ini</option>
                        <option value="7d">7 Hari Terakhir</option>
                        <option value="30d">30 Hari Terakhir</option>
                        <option value="90d">90 Hari Terakhir</option>
                    </select>

                    <button
                        type="button"
                        onClick={() => refetch()}
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors disabled:opacity-50 text-sm"
                    >
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            {loading && (
                <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-8">
                    <div className="flex items-center justify-center">
                        <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
                        <span className="ml-3 text-white">Memuat data transaksi...</span>
                    </div>
                </div>
            )}

            {error && !loading && (
                <div className="bg-slate-800/60 border border-red-500/40 rounded-2xl p-8">
                    <div className="text-center">
                        <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
                        <h3 className="text-lg font-semibold text-white mb-2">Gagal Memuat Data</h3>
                        <p className="text-red-300">{error}</p>
                        <button
                            type="button"
                            onClick={() => refetch()}
                            className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors"
                        >
                            Coba Lagi
                        </button>
                    </div>
                </div>
            )}

            {!loading && !error && (
                <div className="bg-slate-800/60 border border-slate-700/40 rounded-2xl overflow-hidden">
                    <div className="p-6 border-b border-slate-700/40">
                        <div className="flex items-center justify-between">
                            <h2 className="text-lg font-semibold text-white">
                                Daftar Transaksi ({totalTransactions.toLocaleString()})
                            </h2>
                            <div className="flex items-center gap-2 text-sm text-gray-400">
                                <span>Menampilkan {startIndex}-{endIndex} dari {totalTransactions}</span>
                            </div>
                        </div>
                    </div>

                    {transactions.length === 0 ? (
                        <div className="p-8 text-center">
                            <Package className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                            <h3 className="text-lg font-semibold text-white mb-2">Tidak Ada Transaksi</h3>
                            <p className="text-gray-400">Tidak ada transaksi yang sesuai dengan filter yang dipilih.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-slate-900/50">
                                    <tr>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Customer</th>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Store/User</th>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Amount</th>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Status</th>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Payment</th>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Date</th>
                                        <th className="text-left py-4 px-6 text-gray-300 font-medium">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {transactions.map((transaction, index) => (
                                        <tr
                                            key={transaction.id}
                                            className={`border-t border-slate-700/40 hover:bg-slate-700/20 transition-colors ${index % 2 === 0 ? 'bg-slate-900/20' : ''
                                                }`}
                                        >
                                            <td className="py-4 px-6">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 bg-blue-500/20 rounded-full flex items-center justify-center">
                                                        <User className="w-4 h-4 text-blue-400" />
                                                    </div>
                                                    <div>
                                                        <p className="text-white font-medium">{transaction.customer_name}</p>
                                                        {transaction.customer_telegram && (
                                                            <p className="text-gray-400 text-sm">{transaction.customer_telegram}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>

                                            <td className="py-4 px-6">
                                                <div>
                                                    <p className="text-white font-medium">{transaction.store_name || 'Unknown Store'}</p>
                                                    {transaction.user_email && (
                                                        <p className="text-gray-400 text-sm">{transaction.user_email}</p>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="py-4 px-6">
                                                <p className="text-white font-semibold">{formatCurrency(transaction.total_amount)}</p>
                                                {transaction.order_items && transaction.order_items.length > 0 && (
                                                    <p className="text-gray-400 text-sm">{transaction.order_items.length} item(s)</p>
                                                )}
                                            </td>

                                            <td className="py-4 px-6">
                                                <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm border ${getStatusColor(transaction.status)}`}>
                                                    {getStatusIcon(transaction.status)}
                                                    {getStatusText(transaction.status)}
                                                </div>
                                            </td>

                                            <td className="py-4 px-6">
                                                <div className="flex items-center gap-2">
                                                    <CreditCard className="w-4 h-4 text-gray-400" />
                                                    <span className="text-gray-300">{transaction.payment_method || 'N/A'}</span>
                                                </div>
                                            </td>

                                            <td className="py-4 px-6">
                                                <p className="text-white">{new Date(transaction.created_at).toLocaleDateString('id-ID')}</p>
                                                <p className="text-gray-400 text-sm">{new Date(transaction.created_at).toLocaleTimeString('id-ID')}</p>
                                            </td>

                                            <td className="py-4 px-6">
                                                <div className="relative dropdown-container">
                                                    <button
                                                        type="button"
                                                        onClick={() => setOpenDropdownId(openDropdownId === transaction.id ? null : transaction.id)}
                                                        className="p-2 hover:bg-slate-700/50 rounded-lg transition-colors"
                                                        title="More actions"
                                                    >
                                                        <MoreVertical className="w-4 h-4 text-gray-400" />
                                                    </button>

                                                    {openDropdownId === transaction.id && (
                                                        <div className="absolute right-0 top-full mt-1 w-48 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-50">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleViewDetail(transaction)}
                                                                className="w-full text-left px-4 py-2 text-white hover:bg-slate-700 flex items-center gap-2"
                                                            >
                                                                <Eye className="w-4 h-4" />
                                                                View Detail
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopyTransactionId(transaction.id)}
                                                                className="w-full text-left px-4 py-2 text-white hover:bg-slate-700 flex items-center gap-2"
                                                            >
                                                                <Copy className="w-4 h-4" />
                                                                Copy ID
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleExternalLink(transaction)}
                                                                className="w-full text-left px-4 py-2 text-white hover:bg-slate-700 flex items-center gap-2"
                                                            >
                                                                <ExternalLink className="w-4 h-4" />
                                                                Open Order
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {!loading && !error && totalTransactions > 0 && (
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <span className="text-gray-400 text-sm">
                            Menampilkan {startIndex}-{endIndex} dari {totalTransactions} transaksi
                        </span>
                    </div>

                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                            <span className="text-gray-400 text-sm">Per halaman:</span>
                            <select
                                value={itemsPerPage}
                                onChange={(e) => {
                                    setItemsPerPage(Number(e.target.value))
                                    setCurrentPage(1)
                                }}
                                className="px-2 py-1 bg-slate-900/70 border border-slate-700 rounded text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                title="Items per page"
                            >
                                <option value={10}>10</option>
                                <option value={25}>25</option>
                                <option value={50}>50</option>
                                <option value={100}>100</option>
                            </select>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                                disabled={!data.pagination.has_prev}
                                className="flex items-center gap-1 px-3 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors"
                            >
                                <ChevronLeft className="w-4 h-4" />
                                Prev
                            </button>

                            <div className="flex items-center gap-1">
                                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    const pageNum = Math.max(1, Math.min(totalPages - 4, currentPage - 2)) + i
                                    if (pageNum > totalPages) return null

                                    return (
                                        <button
                                            key={pageNum}
                                            type="button"
                                            onClick={() => setCurrentPage(pageNum)}
                                            className={`px-3 py-2 rounded-lg transition-colors ${currentPage === pageNum
                                                    ? 'bg-blue-600 text-white'
                                                    : 'bg-slate-700 hover:bg-slate-600 text-white'
                                                }`}
                                        >
                                            {pageNum}
                                        </button>
                                    )
                                })}
                            </div>

                            <button
                                type="button"
                                onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                                disabled={!data.pagination.has_next}
                                className="flex items-center gap-1 px-3 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors"
                            >
                                Next
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showDetailModal && selectedTransaction && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-slate-800 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                        <div className="p-6 border-b border-slate-700">
                            <div className="flex items-center justify-between">
                                <h3 className="text-xl font-semibold text-white">Detail Transaksi</h3>
                                <button
                                    type="button"
                                    onClick={() => setShowDetailModal(false)}
                                    className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
                                    title="Close modal"
                                >
                                    <X className="w-5 h-5 text-gray-400" />
                                </button>
                            </div>
                        </div>

                        <div className="p-6 space-y-6">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-gray-400 text-sm">Transaction ID</label>
                                    <p className="text-white font-mono">{selectedTransaction.id}</p>
                                </div>
                                <div>
                                    <label className="text-gray-400 text-sm">Order ID</label>
                                    <p className="text-white font-mono">{selectedTransaction.order_id}</p>
                                </div>
                                <div>
                                    <label className="text-gray-400 text-sm">Status</label>
                                    <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm border ${getStatusColor(selectedTransaction.status)}`}>
                                        {getStatusIcon(selectedTransaction.status)}
                                        {getStatusText(selectedTransaction.status)}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-gray-400 text-sm">Total Amount</label>
                                    <p className="text-white font-semibold text-lg">{formatCurrency(selectedTransaction.total_amount)}</p>
                                </div>
                            </div>

                            <div>
                                <h4 className="text-white font-semibold mb-3">Customer Information</h4>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-gray-400 text-sm">Name</label>
                                        <p className="text-white">{selectedTransaction.customer_name}</p>
                                    </div>
                                    <div>
                                        <label className="text-gray-400 text-sm">Telegram</label>
                                        <p className="text-white">{selectedTransaction.customer_telegram || 'N/A'}</p>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <h4 className="text-white font-semibold mb-3">Store & User Information</h4>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-gray-400 text-sm">Store Name</label>
                                        <p className="text-white">{selectedTransaction.store_name || 'N/A'}</p>
                                    </div>
                                    <div>
                                        <label className="text-gray-400 text-sm">User Email</label>
                                        <p className="text-white">{selectedTransaction.user_email || 'N/A'}</p>
                                    </div>
                                    <div>
                                        <label className="text-gray-400 text-sm">User Name</label>
                                        <p className="text-white">{selectedTransaction.user_full_name || 'N/A'}</p>
                                    </div>
                                    <div>
                                        <label className="text-gray-400 text-sm">Payment Method</label>
                                        <p className="text-white">{selectedTransaction.payment_method || 'N/A'}</p>
                                    </div>
                                </div>
                            </div>

                            {selectedTransaction.order_items && selectedTransaction.order_items.length > 0 && (
                                <div>
                                    <h4 className="text-white font-semibold mb-3">Order Items</h4>
                                    <div className="space-y-2">
                                        {selectedTransaction.order_items.map((item, index) => (
                                            <div key={index} className="flex items-center justify-between p-3 bg-slate-900/50 rounded-lg">
                                                <div>
                                                    <p className="text-white font-medium">{item.product_name}</p>
                                                    <p className="text-gray-400 text-sm">Qty: {item.quantity} x {formatCurrency(item.price)}</p>
                                                </div>
                                                <p className="text-white font-semibold">{formatCurrency(item.total)}</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div>
                                <h4 className="text-white font-semibold mb-3">Timestamps</h4>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-gray-400 text-sm">Created At</label>
                                        <p className="text-white">{new Date(selectedTransaction.created_at).toLocaleString('id-ID')}</p>
                                    </div>
                                    <div>
                                        <label className="text-gray-400 text-sm">Updated At</label>
                                        <p className="text-white">{new Date(selectedTransaction.updated_at).toLocaleString('id-ID')}</p>
                                    </div>
                                </div>
                            </div>

                            {selectedTransaction.notes && (
                                <div>
                                    <label className="text-gray-400 text-sm">Notes</label>
                                    <p className="text-white bg-slate-900/50 p-3 rounded-lg">{selectedTransaction.notes}</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
