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
import { formatCurrencyFull } from '@/lib/formatters'
import { getBaseSlug } from '@/constant/global'
import type { SubscriptionHistoryItem } from '@/features/subscription/api/getSubscriptionHistory'

type HistoryStatus = 'completed' | 'pending' | 'failed' | 'expired'
type FilterStatus = 'all' | HistoryStatus

type StatusConfig = {
    label: string
    icon: ElementType
    color: string
    bg: string
}

const statusConfig: Record<HistoryStatus, StatusConfig> = {
    completed: { label: 'Berhasil', icon: CheckCircle2, color: 'text-green-400', bg: 'bg-green-500/10' },
    pending: { label: 'Pending', icon: Clock, color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
    failed: { label: 'Gagal', icon: XCircle, color: 'text-red-400', bg: 'bg-red-500/10' },
    expired: { label: 'Expired', icon: XCircle, color: 'text-gray-400', bg: 'bg-gray-500/10' }
}

const filterOptions: FilterStatus[] = ['all', 'completed', 'pending', 'failed', 'expired']

const planBadgeColors: Record<string, string> = {
    free: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
    basic: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    pro: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    premium: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    enterprise: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
}

function getPlanBadgeColor(slug: string): string {
    return planBadgeColors[getBaseSlug(slug)] ?? planBadgeColors.basic
}

export default function SubscriptionHistoryPage() {
    const router = useRouter()
    const [activeFilter, setActiveFilter] = useState<FilterStatus>('all')
    const [currentPage, setCurrentPage] = useState(1)

    const { data, isLoading: loading } = useSubscriptionHistory({
        page: currentPage,
        status: activeFilter
    })

    const history = data?.history ?? []
    const pagination = data?.pagination ?? null

    const handleFilterChange = (filter: FilterStatus) => {
        setActiveFilter(filter)
        setCurrentPage(1)
    }

    const paginationPages = useMemo(() => {
        if (!pagination || pagination.totalPages <= 1) {
            return [] as number[]
        }

        return Array.from({ length: pagination.totalPages }, (_, index) => index + 1).filter((page) => {
            return page === 1 || page === pagination.totalPages || Math.abs(page - currentPage) <= 1
        })
    }, [currentPage, pagination])

    const formatDate = (dateString: string) => {
        const date = new Date(dateString)
        return date.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        })
    }

    const getStatusConfig = (status: string): StatusConfig => {
        return statusConfig[(status as HistoryStatus)] || statusConfig.pending
    }

    const renderActionButton = (item: SubscriptionHistoryItem) => {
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
            return (
                <span className="px-4 py-2 rounded-lg bg-gray-700/50 text-gray-500 text-sm font-medium">
                    Expired
                </span>
            )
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
                    {filterOptions.map((filter) => (
                        <button
                            key={filter}
                            onClick={() => handleFilterChange(filter)}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeFilter === filter
                                ? 'bg-blue-500 text-white'
                                : 'bg-[#1a2332] text-gray-400 hover:bg-[#243044]'
                                }`}
                        >
                            {filter === 'all' ? 'Semua' : getStatusConfig(filter).label}
                        </button>
                    ))}
                </div>

                {loading ? (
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
                        {history.map((item) => {
                            const status = getStatusConfig(item.status)
                            const StatusIcon = status.icon

                            return (
                                <div
                                    key={item.id}
                                    className="bg-[#1a2332] rounded-xl p-4 border border-gray-800 hover:border-gray-700 transition-all"
                                >
                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                        <div className="flex-1">
                                            {/* Invoice & Plan */}
                                            <div className="flex flex-wrap items-center gap-2 mb-2">
                                                <span className="text-sm font-mono text-gray-300">
                                                    {item.invoice}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded text-xs font-medium border ${getPlanBadgeColor(item.plan_slug)}`}>
                                                    {item.plan_name}
                                                </span>
                                            </div>

                                            {/* Amount & Status */}
                                            <div className="flex flex-wrap items-center gap-3">
                                                <span className="text-white font-semibold">
                                                    {formatCurrencyFull(item.total)}
                                                </span>
                                                <span className="text-xs text-gray-500">
                                                    ({formatCurrencyFull(item.amount)} + {formatCurrencyFull(item.fee)} fee)
                                                </span>
                                                <div className={`flex items-center gap-1 px-2 py-1 rounded-full ${status.bg}`}>
                                                    <StatusIcon className={`w-3 h-3 ${status.color}`} />
                                                    <span className={`text-xs font-medium ${status.color}`}>
                                                        {status.label}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Date */}
                                            <p className="text-xs text-gray-500 mt-2">
                                                {formatDate(item.created_at)}
                                                {item.completed_at && (
                                                    <span className="ml-2 text-green-500">
                                                        • Selesai {formatDate(item.completed_at)}
                                                    </span>
                                                )}
                                            </p>
                                        </div>

                                        <div className="flex gap-2">
                                            {renderActionButton(item)}
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}

                {pagination && pagination.totalPages > 1 && (
                    <div className="flex items-center justify-center gap-2 mt-8">
                        <button
                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            className="p-2 rounded-lg bg-[#1a2332] hover:bg-[#243044] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            <ChevronLeft className="w-5 h-5 text-gray-400" />
                        </button>

                        {paginationPages
                            .map((page, index, filtered) => {
                                const showEllipsis = index > 0 && filtered[index - 1] !== page - 1
                                return (
                                    <div key={page} className="flex items-center gap-2">
                                        {showEllipsis && <span className="text-gray-500">...</span>}
                                        <button
                                            onClick={() => setCurrentPage(page)}
                                            className={`w-10 h-10 rounded-lg text-sm font-medium transition-colors ${currentPage === page
                                                ? 'bg-blue-500 text-white'
                                                : 'bg-[#1a2332] text-gray-400 hover:bg-[#243044]'
                                                }`}
                                        >
                                            {page}
                                        </button>
                                    </div>
                                )
                            })}

                        <button
                            onClick={() => setCurrentPage(p => Math.min(pagination.totalPages, p + 1))}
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
