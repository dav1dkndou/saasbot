import type { ReactNode } from 'react'
import { STOCK_DATE_FORMAT, STOCK_EXPORT_ACTION_CONFIG, STOCK_STATUS_CONFIG, type StockStatusType } from '@/constant/stock'

type ParsedAccount = { email: string; password: string }
type ExportableAccount = { email: string; password?: string | null }
type VariantProduct = { name?: string | null }
type VariantItem = { id: string; name: string; product_id: string; products?: VariantProduct | null }

const FALLBACK_TEXT = '-'

const isStockStatusType = (status: string): status is StockStatusType => status in STOCK_STATUS_CONFIG

const parseDate = (value: string) => {
    const parsedDate = new Date(value)
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate
}

export function getStatusBadge(status: string): ReactNode {
    if (!isStockStatusType(status)) {
        return null
    }

    const config = STOCK_STATUS_CONFIG[status]
    const Icon = config.icon

    return (
        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${config.bgColor} ${config.color}`}>
            <Icon className="w-3 h-3" />
            {config.label}
        </span>
    )
}

export function formatDate(dateString: string): string {
    const parsedDate = parseDate(dateString)
    if (!parsedDate) {
        return FALLBACK_TEXT
    }

    return parsedDate.toLocaleDateString('id-ID', STOCK_DATE_FORMAT.DATE_ONLY as Intl.DateTimeFormatOptions)
}

export function formatDateTime(dateString: string): string {
    const parsedDate = parseDate(dateString)
    if (!parsedDate) {
        return FALLBACK_TEXT
    }

    return parsedDate.toLocaleDateString('id-ID', STOCK_DATE_FORMAT.DATE_TIME as Intl.DateTimeFormatOptions)
}

export function parseAccounts(text: string): ParsedAccount[] {
    return text
        .trim()
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => ({ email: line, password: '' }))
}

export function isDeletableAccount(account: { order_id?: string | null }): boolean {
    return !account.order_id
}

export function getExportActionLabel(action: string): string {
    const config = STOCK_EXPORT_ACTION_CONFIG[action as keyof typeof STOCK_EXPORT_ACTION_CONFIG]
    return config?.label || ''
}

export function exportAccountsToFile(accounts: ExportableAccount[], filename?: string): void {
    const content = accounts.map((account) => (account.password ? `${account.email}:${account.password}` : account.email)).join('\n')
    const blob = new Blob([content], { type: 'text/plain' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = filename || `stock_export_${new Date().toISOString().split('T')[0]}.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
}

export function groupVariantsByProduct(
    variants: VariantItem[],
): Record<string, { productName: string; variants: VariantItem[] }> {
    return variants.reduce<Record<string, { productName: string; variants: VariantItem[] }>>((grouped, variant) => {
        const productId = variant.product_id
        const productName = variant.products?.name || 'Unknown Product'

        if (!grouped[productId]) {
            grouped[productId] = {
                productName,
                variants: [],
            }
        }

        grouped[productId].variants.push(variant)
        return grouped
    }, {})
}

export function getPaginationDisplay(page: number, limit: number, total: number): { start: number; end: number; total: number } {
    const start = (page - 1) * limit + 1
    const end = Math.min(page * limit, total)
    return { start, end, total }
}

export function getPageNumbers(page: number, totalPages: number, displayRange = 5): (number | string)[] {
    const pages: (number | string)[] = []

    if (totalPages <= displayRange + 2) {
        for (let index = 1; index <= totalPages; index += 1) {
            pages.push(index)
        }
        return pages
    }

    pages.push(1)

    if (page > 3) {
        pages.push('...')
    }

    const start = Math.max(2, page - 1)
    const end = Math.min(totalPages - 1, page + 1)
    for (let index = start; index <= end; index += 1) {
        pages.push(index)
    }

    if (page < totalPages - 2) {
        pages.push('...')
    }

    pages.push(totalPages)
    return pages
}

export function buildQueryString(params: Record<string, string | number | undefined>): string {
    const searchParams = new URLSearchParams()

    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            searchParams.append(key, String(value))
        }
    })

    return searchParams.toString()
}

export function isDateExpired(dateString: string | null): boolean {
    if (!dateString) {
        return false
    }

    const parsedDate = parseDate(dateString)
    if (!parsedDate) {
        return false
    }

    return parsedDate < new Date()
}

export function devLog(message: string, data?: unknown): void {
    if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
        console.warn(`[Stock] ${message}`, data)
    }
}