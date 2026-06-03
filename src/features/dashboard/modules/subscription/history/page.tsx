'use client'

import { useMemo, useState, type ElementType } from 'react'
import { useRouter } from 'next/navigation'
import {
    CheckCircle2,
    Clock,
    XCircle,
    ExternalLink,
    ChevronLeft,
    ChevronRight,
    Loader2,
    CreditCard
} from 'lucide-react'
import { useSubscriptionHistory } from '@/features/subscription'
import type { SubscriptionHistoryItem } from '@/features/subscription/api/getSubscriptionHistory'

type HistoryStatus = 'completed' | 'pending' | 'failed' | 'expired'
type FilterStatus = 'all' | 'completed' | 'pending' | 'expired'

type StatusConfig = {
    label: string
    icon: ElementType
    color: string
    bg: string
}

const STATUS_CONFIG: Record<HistoryStatus, StatusConfig> = {
    completed: { label: 'Berhasil', icon: CheckCircle2, color: 'text-green-400', bg: 'bg-green-500/10' },
    pending: { label: 'Pending', icon: Clock, color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
    failed: { label: 'Gagal', icon: XCircle, color: 'text-red-400', bg: 'bg-red-500/10' },
    expired: { label: 'Expired', icon: XCircle, color: 'text-gray-400', bg: 'bg-gray-500/10' },
}

const PLAN_COLORS: Record<string, string> = {
    pro_monthly: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    pro_yearly: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    basic_monthly: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    basic_yearly: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    free: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
}

const FILTERS: FilterStatus[] = ['all', 'completed', 'pending', 'expired']

const CURRENCY_FORMATTER = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
})

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
})

const getStatusConfig = (status: string): StatusConfig => {
    if (status in STATUS_CONFIG) {
        return STATUS_CONFIG[status as HistoryStatus]
    }

    return STATUS_CONFIG.pending
}

const getPlanColor = (planSlug: string) => PLAN_COLORS[planSlug] || PLAN_COLORS.free

const formatDate = (value: string) => DATE_TIME_FORMATTER.format(new Date(value))

const formatCurrency = (amount: number) => CURRENCY_FORMATTER.format(amount)

const getPaginationPages = (currentPage: number, totalPages: number): (number | 'ellipsis')[] => {
    const pages: (number | 'ellipsis')[] = []

    for (let page = 1; page <= totalPages; page += 1) {
        const isEdge = page === 1 || page === totalPages
        const isNearCurrent = Math.abs(page - currentPage) <= 1

        if (isEdge || isNearCurrent) {
            pages.push(page)
            continue
        }

        if (pages[pages.length - 1] !== 'ellipsis') {
            pages.push('ellipsis')
        }
    }

    return pages
}

export default function SubscriptionHistoryPage() {
    const router = useRouter()
    const [activeFilter, setActiveFilter] = useState<FilterStatus>('all')
    const [currentPage, setCurrentPage] = useState(1)

    const { data, isLoading } = useSubscriptionHistory({
        page: currentPage,
        status: activeFilter,
    })

    const history = data?.history || []
    const pagination = data?.pagination

    const handleFilterChange = (filter: FilterStatus) => {
        setActiveFilter(filter)
        setCurrentPage(1)
    }

    const pages = useMemo(
        () => (pagination ? getPaginationPages(currentPage, pagination.totalPages) : []),
        [currentPage, pagination],
    )

    const renderAction = (item: SubscriptionHistoryItem) => {
        if (item.status === 'pending') {
            return (
                <button
                    onClick={() => router.push(`/subscription/invoice/${item.gateway_invoice}`)}
                    className="px-4 py-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-white text-sm font-medium transition-colors flex items-center gap-2"
                >
                    Bayar Sekarang
                </button>
            )
        }

        if (item.status === 'expired') {
            return <span className="px-4 py-2 rounded-lg bg-gray-700/50 text-gray-500 text-sm font-medium">Expired</span>
        }

        return (
            <button
                onClick={() => router.push(`/subscription/invoice/${item.gateway_invoice}`)}
                className="px-4 py-2 rounded-lg bg-[#243044] hover:bg-[#2d3a4f] text-gray-300 text-sm font-medium transition-colors flex items-center gap-2"
            >
                <ExternalLink className="w-4 h-4" />
                Lihat Invoice
            </button>
        )
    }

    const renderHistoryItem = (item: SubscriptionHistoryItem) => {
        const status = getStatusConfig(item.status)
        const StatusIcon = status.icon

        return (
            <div
                key={item.id}
                className="bg-[#1a2332] rounded-xl p-4 border border-gray-800 hover:border-gray-700 transition-all"
            >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                            <span className="text-sm font-mono text-gray-300">
                                {item.invoice}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-xs font-medium border ${getPlanColor(item.plan_slug)}`}>
                                {item.plan_name}
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            <span className="text-white font-semibold">
                                {formatCurrency(item.total)}
                            </span>
                            <span className="text-xs text-gray-500">
                                ({formatCurrency(item.amount)} + {formatCurrency(item.fee)} fee)
                            </span>
                            <div className={`flex items-center gap-1 px-2 py-1 rounded-full ${status.bg}`}>
                                <StatusIcon className={`w-3 h-3 ${status.color}`} />
                                <span className={`text-xs font-medium ${status.color}`}>
                                    {status.label}
                                </span>
                            </div>
                        </div>

                        <p className="text-xs text-gray-500 mt-2">
                            {formatDate(item.created_at)}
                            {item.completed_at && (
                                <span className="ml-2 text-green-500">
                                    • Selesai {formatDate(item.completed_at)}
                                </span>
                            )}
                        </p>
                    </div>

                    <div className="flex gap-2">{renderAction(item)}</div>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen p-6">
            <div className="max-w-4xl mx-auto">
                <div className="flex items-center gap-4 mb-6">
                    <div className="flex items-center gap-3">
                        <div>
                            <h1 className="text-2xl font-bold text-white">Riwayat Subscription</h1>
                            <p className="text-sm text-gray-400">Daftar pembayaran upgrade plan</p>
                        </div>
                    </div>
                </div>

                <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
                    {FILTERS.map((filter) => (
                        <button
                            key={filter}
                            onClick={() => handleFilterChange(filter)}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeFilter === filter ? 'bg-blue-500 text-white' : 'bg-[#1a2332] text-gray-400 hover:bg-[#243044]'
                                }`}
                        >
                            {filter === 'all' ? 'Semua' : getStatusConfig(filter).label}
                        </button>
                    ))}
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center py-20">
                        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
                    </div>
                ) : history.length === 0 ? (
                    <div className="bg-[#1a2332] rounded-xl p-8 text-center border border-gray-800">
                        <CreditCard className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                        <p className="text-gray-400">Belum ada riwayat pembayaran</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {history.map(renderHistoryItem)}
                    </div>
                )}

                {pagination && pagination.totalPages > 1 && (
                    <div className="flex items-center justify-center gap-2 mt-8">
                        <button
                            onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                            disabled={currentPage === 1}
                            className="p-2 rounded-lg bg-[#1a2332] hover:bg-[#243044] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            <ChevronLeft className="w-5 h-5 text-gray-400" />
                        </button>

                        {pages.map((pageItem, index) => {
                            if (pageItem === 'ellipsis') {
                                return (
                                    <span key={`ellipsis-${index}`} className="text-gray-500">
                                        ...
                                    </span>
                                )
                            }

                            return (
                                <button
                                    key={pageItem}
                                    onClick={() => setCurrentPage(pageItem)}
                                    className={`w-10 h-10 rounded-lg text-sm font-medium transition-colors ${currentPage === pageItem
                                            ? 'bg-blue-500 text-white'
                                            : 'bg-[#1a2332] text-gray-400 hover:bg-[#243044]'
                                        }`}
                                >
                                    {pageItem}
                                </button>
                            )
                        })}

                        <button
                            onClick={() => setCurrentPage((page) => Math.min(pagination.totalPages, page + 1))}
                            disabled={currentPage === pagination.totalPages}
                            className="p-2 rounded-lg bg-[#1a2332] hover:bg-[#243044] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            <ChevronRight className="w-5 h-5 text-gray-400" />
                        </button>
                    </div>
                )}

                {pagination && (
                    <p className="text-center text-sm text-gray-500 mt-4">
                        Menampilkan {history.length} dari {pagination.total} transaksi
                    </p>
                )}
            </div>
        </div>
    )
}
