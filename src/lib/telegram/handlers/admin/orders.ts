import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbOrder } from '../../types'
import { postInternalApi, requireAdminAccess, trySetLoadingState } from './shared'

async function handleAdminOrders(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager)
        if (!telegramId) {
            return
        }

        const ordersData = await postInternalApi<{ success: boolean; data?: DbOrder[]; total?: number }>(manager, '/api/orders', 10)

        if (!ordersData.success || !ordersData.data?.length) {
            ctx.reply(' Tidak ada pesanan ditemukan.')
            return
        }

        let message = ' *ORDER MANAGEMENT*\n\n'
        message += `Total: ${ordersData.total || 0} pesanan\n\n`

        ordersData.data.slice(0, 5).forEach((order: DbOrder, index: number) => {
            message += `${index + 1}. Order #${order.id.substring(0, 8)}\n`
            message += ` ${order.user_name || 'Unknown'}\n`
            message += ` Rp ${Number(order.total_amount).toLocaleString()}\n`
            message += ` ${order.status} | ${order.payment_status}\n\n`
        })

        const keyboard = [
            ['Refresh Orders', ' Kembali ke Menu Utama']
        ]

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminOrders:', error)
        ctx.reply(' Gagal memuat data pesanan.')
    }
}

async function handleAdminOrdersEdit(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit')
        if (!telegramId) {
            return
        }

        await trySetLoadingState(ctx, ' Loading data pesanan...')
        const ordersData = await postInternalApi<{ success: boolean; data?: DbOrder[]; total?: number }>(manager, '/api/orders', 10)

        if (!ordersData.success || !ordersData.data?.length) {
            await ctx.editMessageText(' *ORDER MANAGEMENT*\n\n Tidak ada pesanan ditemukan.', {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [[
                        { text: 'Refresh', callback_data: 'admin_orders' },
                        { text: ' Kembali', callback_data: 'admin_back_main' }
                    ]]
                }
            })
            return
        }

        let message = ' *ORDER MANAGEMENT*\n\n'
        message += `Total: ${ordersData.total || 0} pesanan\n\n`

        ordersData.data.slice(0, 5).forEach((order: DbOrder, index: number) => {
            message += `${index + 1}. Order #${order.id.substring(0, 8)}\n`
            message += ` ${order.user_name || 'Unknown'}\n`
            message += ` Rp ${Number(order.total_amount).toLocaleString()}\n`
            message += ` ${order.status} | ${order.payment_status}\n\n`
        })

        await ctx.editMessageText(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: [[
                    { text: 'Refresh', callback_data: 'admin_orders' },
                    { text: ' Kembali', callback_data: 'admin_back_main' }
                ]]
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminOrdersEdit:', error)
        try {
            await ctx.editMessageText(' Gagal memuat data pesanan.')
        } catch (_e) {
            ctx.reply(' Gagal memuat data pesanan.')
        }
    }
}

export {
    handleAdminOrders,
    handleAdminOrdersEdit
}
