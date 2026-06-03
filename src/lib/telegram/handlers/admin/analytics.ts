import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { postInternalApi, requireAdminAccess, trySetLoadingState, type AnalyticsData } from './shared'

const ANALYTICS_ENDPOINT = '/api/analytics/dashboard'
const ANALYTICS_ERROR_MESSAGE = ' Gagal memuat data analytics.'

function buildAnalyticsMessage(data: AnalyticsData): string {
    let message = ' *ANALYTICS DASHBOARD*\n\n'
    message += ` Total Revenue: Rp ${(data.totalRevenue || 0).toLocaleString()}\n`
    message += ` Total Orders: ${data.totalOrders || 0}\n`
    message += ` Total Customers: ${data.totalCustomers || 0}\n`
    message += ` Total Products: ${data.totalProducts || 0}\n\n`
    message += ` Hari ini:\n`
    message += ` Revenue: Rp ${(data.todayRevenue || 0).toLocaleString()}\n`
    message += ` Orders: ${data.todayOrders || 0}\n\n`
    message += ` Summary:\n`
    message += ` Avg Order: Rp ${(data.summary?.averageOrderValue || 0).toLocaleString()}\n`
    message += ` Conversion: ${data.summary?.conversionRate || 0}%`
    return message
}

function getAnalyticsInlineKeyboard(retryLabel: 'Refresh' | 'Retry') {
    return {
        inline_keyboard: [[
            { text: retryLabel, callback_data: 'admin_analytics' },
            { text: ' Kembali', callback_data: 'admin_back_main' }
        ]]
    }
}

async function handleAdminAnalytics(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager)
        if (!telegramId) {
            return
        }

        const analyticsData = await postInternalApi<{ success: boolean; data?: AnalyticsData }>(manager, ANALYTICS_ENDPOINT)

        if (analyticsData.success && analyticsData.data) {
            const message = buildAnalyticsMessage(analyticsData.data)

            const keyboard = [
                ['Refresh Analytics', ' Kembali ke Menu Utama']
            ]

            ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    keyboard,
                    resize_keyboard: true,
                    one_time_keyboard: false
                }
            })
        } else {
            ctx.reply(ANALYTICS_ERROR_MESSAGE)
        }
    } catch (error) {
        logger.error('Error in handleAdminAnalytics:', error)
        ctx.reply(ANALYTICS_ERROR_MESSAGE)
    }
}

async function handleAdminAnalyticsEdit(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit')
        if (!telegramId) {
            return
        }

        await trySetLoadingState(ctx, ' Loading data analytics...')
        const analyticsData = await postInternalApi<{ success: boolean; data?: AnalyticsData }>(manager, ANALYTICS_ENDPOINT)

        if (analyticsData.success && analyticsData.data) {
            const message = buildAnalyticsMessage(analyticsData.data)

            await ctx.editMessageText(message, {
                parse_mode: 'Markdown',
                reply_markup: getAnalyticsInlineKeyboard('Refresh')
            })
        } else {
            await ctx.editMessageText(ANALYTICS_ERROR_MESSAGE, {
                reply_markup: getAnalyticsInlineKeyboard('Retry')
            })
        }
    } catch (error) {
        logger.error('Error in handleAdminAnalyticsEdit:', error)
        try {
            await ctx.editMessageText(ANALYTICS_ERROR_MESSAGE)
        } catch (_e) {
            ctx.reply(ANALYTICS_ERROR_MESSAGE)
        }
    }
}

export {
    handleAdminAnalytics,
    handleAdminAnalyticsEdit
}
