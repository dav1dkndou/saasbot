import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { getInternalApiUrl } from '@/lib/url-utils'

type ProductRef = {
    id?: string
    name?: string
}

type VariantRef = {
    id: string
    name: string
    products?: ProductRef | null
}

type AccountCredentials = {
    email: string
    password: string
}

type StockInputRow = {
    email: string
    expired_date: string | null
}

type AnalyticsData = {
    totalRevenue?: number
    totalOrders?: number
    totalCustomers?: number
    totalProducts?: number
    todayRevenue?: number
    todayOrders?: number
    summary?: {
        averageOrderValue?: number
        conversionRate?: number
    }
}

async function isAdminUser(telegramId: number, manager: TelegramBotManager): Promise<boolean> {
    if (manager.adminUsers.has(telegramId)) {
        return true
    }

    try {
        const { data: botData } = await supabaseServiceRole
            .from('bots')
            .select('id')
            .eq('telegram_token', manager.config.token)
            .single()

        if (!botData) return false

        const { data: customer } = await supabaseServiceRole
            .from('customers')
            .select('is_admin')
            .eq('telegram_id', telegramId)
            .eq('bot_id', botData.id)
            .single()

        if (customer?.is_admin) {
            manager.adminUsers.add(telegramId)
            logger.dev('[Bot] Admin restored from DB for:', telegramId)
            return true
        }
    } catch (error) {
        logger.error('Error checking admin status:', error)
    }

    return false
}

function getProductNameFromVariant(variant: { products?: unknown }): string {
    const product = variant.products as ProductRef | null | undefined
    return product?.name || '-'
}

function getProductIdFromVariant(variant: { products?: unknown }): string {
    const product = variant.products as ProductRef | null | undefined
    return product?.id || ''
}

function getVariantRefFromAccount(account: { product_variants?: unknown }): VariantRef | null {
    return (account.product_variants as VariantRef | null | undefined) || null
}

function formatJakartaTime(): string {
    return new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta'
    })
}

function getAccountCredentials(accountData: unknown): AccountCredentials {
    const data = (accountData as { email?: string; username?: string; password?: string } | null | undefined) || {}
    return {
        email: data.email || data.username || '-',
        password: data.password || '-'
    }
}

function parseStockInputRow(line: string): StockInputRow | null {
    const trimmedLine = line.trim()
    if (!trimmedLine) {
        return null
    }

    if (!trimmedLine.includes('::')) {
        return { email: trimmedLine, expired_date: null }
    }

    const [data, expiredStr] = trimmedLine.split('::').map(p => p.trim())
    if (!data) {
        return null
    }

    if (!expiredStr) {
        return { email: data, expired_date: null }
    }

    const dateMatch = expiredStr.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (dateMatch) {
        return { email: data, expired_date: `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T23:59:59.000Z` }
    }

    const dateMatch2 = expiredStr.match(/^(\d{2})-(\d{2})-(\d{4})$/)
    if (dateMatch2) {
        return { email: data, expired_date: `${dateMatch2[3]}-${dateMatch2[2]}-${dateMatch2[1]}T23:59:59.000Z` }
    }

    return { email: data, expired_date: null }
}

async function requireAdminAccess(
    ctx: Context,
    manager: TelegramBotManager,
    mode: 'reply' | 'edit' = 'reply',
    deniedMessage: string = ' Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.'
): Promise<number | null> {
    const telegramId = ctx.from?.id
    if (telegramId && await isAdminUser(telegramId, manager)) {
        return telegramId
    }

    if (mode === 'edit') {
        await ctx.editMessageText(deniedMessage)
    } else {
        await ctx.reply(deniedMessage)
    }

    return null
}

async function postInternalApi<T>(
    manager: TelegramBotManager,
    path: string,
    limit?: number
): Promise<T> {
    const body: { bot_token: string; limit?: number } = {
        bot_token: manager.config.token
    }

    if (typeof limit === 'number') {
        body.limit = limit
    }

    const response = await fetch(getInternalApiUrl(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    })

    return response.json() as Promise<T>
}

async function trySetLoadingState(ctx: Context, message: string) {
    try {
        await ctx.editMessageText(message)
    } catch (_e) {
        logger.dev('Could not edit to loading state')
    }
}

export {
    type AnalyticsData,
    type StockInputRow,
    type VariantRef,
    formatJakartaTime,
    getAccountCredentials,
    getProductIdFromVariant,
    getProductNameFromVariant,
    getVariantRefFromAccount,
    parseStockInputRow,
    postInternalApi,
    requireAdminAccess,
    trySetLoadingState
}
