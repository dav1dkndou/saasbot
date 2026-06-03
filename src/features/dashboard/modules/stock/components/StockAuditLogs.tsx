'use client'

import { useCallback, useEffect, useMemo, useState, type ElementType, type ReactNode } from 'react'
import {
    Calendar,
    ChevronLeft,
    ChevronRight,
    Download,
    Filter,
    History,
    Loader2,
    Package,
    Pencil,
    RefreshCw,
    Search,
    Trash2,
    X,
} from 'lucide-react'

interface StockLogMetadata {
    email?: string
    accounts?: string[]
    affected_emails?: string[]
    deleted_emails?: string[]
    product?: string
    variant?: string
    count?: number
    new_status?: string
    expired_date?: string
    [key: string]: unknown
}

interface ActivityLog {
    id: string
    action: string
    description: string
    metadata: StockLogMetadata
    created_at: string
    ip_address?: string
}

interface PaginationData {
    page: number
    limit: number
    total: number
    totalPages: number
}

interface StockLogsResponse {
    success: boolean
    data: ActivityLog[]
    pagination: PaginationData
    actions: string[]
}

interface ActionConfig {
    label: string
    color: string
    icon: ElementType
}

const SEARCH_DEBOUNCE_MS = 300
const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 15

const ACTION_LABELS: Record<string, ActionConfig> = {
    'stock.import': { label: 'Import Stok', color: 'bg-green-500/20 text-green-400', icon: Package },
    'stock.update': { label: 'Update Stok', color: 'bg-blue-500/20 text-blue-400', icon: Pencil },
    'stock.delete': { label: 'Hapus Stok', color: 'bg-red-500/20 text-red-400', icon: Trash2 },
    'stock.bulk_delete': { label: 'Hapus Massal', color: 'bg-red-500/20 text-red-400', icon: Trash2 },
    'stock.export': { label: 'Export Stok', color: 'bg-purple-500/20 text-purple-400', icon: Download },
    'stock.bulk_status_change': { label: 'Ubah Status', color: 'bg-yellow-500/20 text-yellow-400', icon: RefreshCw },
}

const STATUS_COLORS: Record<string, string> = {
    available: 'text-green-400',
    used: 'text-gray-400',
    reserved: 'text-yellow-400',
    expired: 'text-red-400',
}

const getActionConfig = (action: string): ActionConfig => {
    return ACTION_LABELS[action] || {
        label: action,
        color: 'bg-slate-500/20 text-slate-400',
        icon: History,
    }
}

const formatDate = (dateValue: string) => {
    const parsedDate = new Date(dateValue)
    if (Number.isNaN(parsedDate.getTime())) {
        return '-'
    }

    return parsedDate.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    })
}

const buildMetadataDetails = (metadata: StockLogMetadata): ReactNode[] => {
    const details: ReactNode[] = []

    if (metadata.email && !metadata.accounts) {
        details.push(
            <span key="email" className="text-blue-300 font-mono">
                {metadata.email}
            </span>,
        )
    }

    if (metadata.product) {
        details.push(<span key="product">{metadata.product}</span>)
    }

    if (metadata.variant) {
        details.push(<span key="variant">{metadata.variant}</span>)
    }

    if (typeof metadata.count === 'number' && metadata.count > 1) {
        details.push(
            <span key="count" className="text-white/80">
                {metadata.count} akun
            </span>,
        )
    }

    if (Array.isArray(metadata.affected_emails) && metadata.affected_emails.length > 0) {
        const previewEmails = metadata.affected_emails.slice(0, 2)
        const moreCount = metadata.affected_emails.length - 2
        details.push(
            <span key="affected-emails" className="text-blue-300 font-mono text-[10px]">
                {previewEmails.join(', ')}
                {moreCount > 0 ? `, +${moreCount} lainnya` : ''}
            </span>,
        )
    }

    if (
        Array.isArray(metadata.deleted_emails)
        && metadata.deleted_emails.length > 0
        && (!Array.isArray(metadata.affected_emails) || metadata.affected_emails.length === 0)
    ) {
        const previewEmails = metadata.deleted_emails.slice(0, 2)
        const moreCount = metadata.deleted_emails.length - 2
        details.push(
            <span key="deleted-emails" className="text-red-300 font-mono text-[10px]">
                {previewEmails.join(', ')}
                {moreCount > 0 ? `, +${moreCount} lainnya` : ''}
            </span>,
        )
    }

    if (metadata.new_status) {
        details.push(
            <span key="new-status" className={STATUS_COLORS[metadata.new_status] || 'text-white'}>
                {'>'} {metadata.new_status}
            </span>,
        )
    }

    if (metadata.expired_date) {
        details.push(
            <span key="expired-date">Exp: {new Date(metadata.expired_date).toLocaleDateString('id-ID')}</span>,
        )
    }

    return details
}

const getVisiblePageNumbers = (currentPage: number, totalPages: number, maxVisible = 5): number[] => {
    if (totalPages <= 0) {
        return []
    }

    const visibleCount = Math.min(maxVisible, totalPages)
    let startPage = 1

    if (totalPages > maxVisible) {
        if (currentPage <= 3) {
            startPage = 1
        } else if (currentPage >= totalPages - 2) {
            startPage = totalPages - visibleCount + 1
        } else {
            startPage = currentPage - 2
        }
    }

    return Array.from({ length: visibleCount }, (_, index) => startPage + index)
}

export default function StockAuditLogs() {
    const [logs, setLogs] = useState<ActivityLog[]>([])
    const [loading, setLoading] = useState(true)
    const [page, setPage] = useState(DEFAULT_PAGE)
    const [total, setTotal] = useState(0)
    const [totalPages, setTotalPages] = useState(0)
    const [availableActions, setAvailableActions] = useState<string[]>([])

    const [searchTerm, setSearchTerm] = useState('')
    const [selectedAction, setSelectedAction] = useState('all')
    const [dateFrom, setDateFrom] = useState('')
    const [dateTo, setDateTo] = useState('')
    const [showFilters, setShowFilters] = useState(false)
    const [debouncedSearch, setDebouncedSearch] = useState('')

    useEffect(() => {
        const timerId = window.setTimeout(() => {
            setDebouncedSearch(searchTerm)
        }, SEARCH_DEBOUNCE_MS)

        return () => {
            window.clearTimeout(timerId)
        }
    }, [searchTerm])

    const fetchLogs = useCallback(async () => {
        setLoading(true)

        try {
            const params = new URLSearchParams({
                page: String(page),
                limit: String(DEFAULT_LIMIT),
            })

            if (selectedAction !== 'all') {
                params.append('action', selectedAction)
            }

            if (dateFrom) {
                params.append('date_from', dateFrom)
            }

            if (dateTo) {
                params.append('date_to', dateTo)
            }

            if (debouncedSearch) {
                params.append('search', debouncedSearch)
            }

            const response = await fetch(`/api/stock/logs?${params.toString()}`)
            const payload = (await response.json()) as StockLogsResponse

            if (payload.success) {
                setLogs(payload.data)
                setTotal(payload.pagination.total)
                setTotalPages(payload.pagination.totalPages)
                setAvailableActions(payload.actions)
            }
        } catch {
            setLogs([])
            setTotal(0)
            setTotalPages(0)
        } finally {
            setLoading(false)
        }
    }, [dateFrom, dateTo, debouncedSearch, page, selectedAction])

    useEffect(() => {
        void fetchLogs()
    }, [fetchLogs])

    useEffect(() => {
        setPage(DEFAULT_PAGE)
    }, [selectedAction, dateFrom, dateTo, debouncedSearch])

    const clearFilters = () => {
        setSearchTerm('')
        setSelectedAction('all')
        setDateFrom('')
        setDateTo('')
        setPage(DEFAULT_PAGE)
    }

    const hasActiveFilters = selectedAction !== 'all' || Boolean(dateFrom) || Boolean(dateTo) || Boolean(searchTerm)
    const visiblePages = useMemo(() => getVisiblePageNumbers(page, totalPages), [page, totalPages])

    return (
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl">
            <div className="p-4 border-b border-slate-600/30">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-blue-500/20 rounded-lg">
                            <History className="w-5 h-5 text-blue-400" />
                        </div>
                        <div>
                            <h3 className="text-lg font-semibold text-white">Audit Log Stok</h3>
                            <p className="text-white/50 text-sm">Riwayat perubahan dan aktivitas stok</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setShowFilters((previous) => !previous)}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${showFilters || hasActiveFilters
                                    ? 'bg-blue-500/20 text-blue-400'
                                    : 'bg-slate-600/50 text-white/70 hover:bg-slate-600'
                                }`}
                        >
                            <Filter className="w-4 h-4" />
                            Filter
                            {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-blue-400" />}
                        </button>

                        <button
                            onClick={() => {
                                void fetchLogs()
                            }}
                            className="flex items-center gap-2 px-3 py-2 bg-slate-600/50 hover:bg-slate-600 text-white/70 rounded-lg text-sm font-medium transition-colors"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                            Refresh
                        </button>
                    </div>
                </div>

                {showFilters && (
                    <div className="mt-4 pt-4 border-t border-slate-600/30 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                                <input
                                    type="text"
                                    placeholder="Cari deskripsi..."
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                                />
                            </div>

                            <select
                                value={selectedAction}
                                onChange={(event) => setSelectedAction(event.target.value)}
                                className="bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="all">Semua Aksi</option>
                                {availableActions.map((action) => (
                                    <option key={action} value={action}>
                                        {getActionConfig(action).label}
                                    </option>
                                ))}
                            </select>

                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                                <input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(event) => setDateFrom(event.target.value)}
                                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                                />
                            </div>

                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                                <input
                                    type="date"
                                    value={dateTo}
                                    onChange={(event) => setDateTo(event.target.value)}
                                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                        </div>

                        {hasActiveFilters && (
                            <button
                                onClick={clearFilters}
                                className="flex items-center gap-1 text-sm text-white/60 hover:text-white transition-colors"
                            >
                                <X className="w-3 h-3" />
                                Hapus semua filter
                            </button>
                        )}
                    </div>
                )}
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                </div>
            ) : logs.length === 0 ? (
                <div className="text-center py-12">
                    <History className="w-12 h-12 mx-auto text-white/30 mb-3" />
                    <p className="text-white/50">Tidak ada log ditemukan</p>
                    <p className="text-white/30 text-sm mt-1">
                        {hasActiveFilters ? 'Coba ubah filter pencarian' : 'Aktivitas stok akan muncul di sini'}
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead className="bg-slate-800/50">
                            <tr>
                                <th className="text-left text-white/70 text-xs font-medium px-4 py-3">Waktu</th>
                                <th className="text-left text-white/70 text-xs font-medium px-4 py-3">Aksi</th>
                                <th className="text-left text-white/70 text-xs font-medium px-4 py-3">Deskripsi</th>
                                <th className="text-left text-white/70 text-xs font-medium px-4 py-3 hidden lg:table-cell">Detail</th>
                                <th className="text-left text-white/70 text-xs font-medium px-4 py-3 hidden md:table-cell">IP Address</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-600/30">
                            {logs.map((log) => {
                                const actionConfig = getActionConfig(log.action)
                                const ActionIcon = actionConfig.icon
                                const metadataDetails = buildMetadataDetails(log.metadata)

                                return (
                                    <tr key={log.id} className="hover:bg-slate-700/30 transition-colors">
                                        <td className="px-4 py-3">
                                            <span className="text-white/80 text-xs whitespace-nowrap">{formatDate(log.created_at)}</span>
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${actionConfig.color}`}
                                            >
                                                <ActionIcon className="w-3 h-3" />
                                                {actionConfig.label}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3">
                                            <span className="text-white text-sm">{log.description}</span>
                                        </td>
                                        <td className="px-4 py-3 hidden lg:table-cell">
                                            <div className="text-white/60 text-xs">
                                                {metadataDetails.length > 0 ? (
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {metadataDetails.map((detail, index) => (
                                                            <span key={`${log.id}-detail-${index}`}>
                                                                {index > 0 && <span className="text-white/30 mx-1">•</span>}
                                                                {detail}
                                                            </span>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    '-'
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 hidden md:table-cell">
                                            <span className="text-white/50 text-xs font-mono">{log.ip_address || '-'}</span>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {!loading && total > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-600/30">
                    <span className="text-white/50 text-xs">
                        Menampilkan {(page - 1) * DEFAULT_LIMIT + 1} - {Math.min(page * DEFAULT_LIMIT, total)} dari {total} log
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setPage((current) => Math.max(1, current - 1))}
                            disabled={page <= 1}
                            className="p-1.5 hover:bg-slate-600/50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                            <ChevronLeft className="w-4 h-4 text-white" />
                        </button>

                        {visiblePages.map((pageNumber) => (
                            <button
                                key={pageNumber}
                                onClick={() => setPage(pageNumber)}
                                className={`min-w-[32px] h-8 px-2 text-xs rounded-lg transition-colors ${page === pageNumber ? 'bg-blue-500 text-white font-medium' : 'text-white/70 hover:bg-slate-600/50'
                                    }`}
                            >
                                {pageNumber}
                            </button>
                        ))}

                        <button
                            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                            disabled={page >= totalPages}
                            className="p-1.5 hover:bg-slate-600/50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                            <ChevronRight className="w-4 h-4 text-white" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}