import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { MessagingHandler } from '../messaging.handler'
import { generateAutoLoginToken, buildAutoLoginUrl } from '@/lib/auto-login-tokens'
import type { InlineKeyboard } from '../../types'

export async function handleMyOrders(ctx: Context, manager: TelegramBotManager) {
    try {
        const user = ctx.from
        if (!user) {
            MessagingHandler.sendOrEditMessage(ctx, ' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        const botId = await manager.getBotId()
        if (!botId) {
            logger.error(' [Bot] Cannot load orders: bot_id not found')
            MessagingHandler.sendOrEditMessage(ctx, ' Terjadi kesalahan sistem.')
            return
        }

        const telegramUserId = typeof user.id === 'string' ? parseInt(user.id) : user.id
        logger.dev('[Bot] Loading transaction history for user:', {
            user_id: user.id,
            telegram_user_id: telegramUserId,
            bot_id: botId,
            type: typeof telegramUserId
        })

        const { data: orders, error } = await supabaseServiceRole
            .from('orders')
            .select(
                `
          *,
          order_items (
            *,
            products (*)
          ),
          stores!inner (
            id,
            bot_id
          )
        `
            )
            .eq('telegram_user_id', telegramUserId)
            .eq('stores.bot_id', botId)
            .order('created_at', { ascending: false })

        logger.dev('[Bot] Orders query result:', {
            ordersCount: orders?.length || 0,
            hasError: !!error,
            errorMessage: error?.message,
            errorDetails: error?.details,
            telegram_user_id: user.id
        })

        if (error) {
            logger.error(' [Bot] Error loading orders:', error)
            MessagingHandler.sendOrEditMessage(ctx, ' Gagal memuat riwayat pesanan.')
            return
        }

        if (!orders?.length) {
            const message = ' *RIWAYAT TRANSAKSI*\n\n' + ' Anda belum memiliki riwayat pesanan.\n\n' + ' Mulai berbelanja sekarang!'

            const keyboard = [[' Mulai Belanja', ' Kembali ke Menu']]

            ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    keyboard: keyboard,
                    resize_keyboard: true,
                    one_time_keyboard: false
                }
            })
            return
        }

        logger.dev(`[Bot] Found ${orders.length} orders for user`)

        let message = ''
        message += ' *RIWAYAT TRANSAKSI*\n'
        message += `Total: *${orders.length} transaksi*\n\n`

        if (manager.botSlug && manager.botId) {
            const tokenResult = await generateAutoLoginToken(
                telegramUserId,
                manager.botId,
                manager.botSlug,
                5
            )

            if (tokenResult.success && tokenResult.token) {
                const baseUrl = process.env.NEXT_PUBLIC_APP_URL || ''
                const autoLoginUrl = buildAutoLoginUrl(baseUrl, tokenResult.token)
                message += `_ Untuk riwayat transaksi lengkap, buka:_\n`
                message += `[ Web Store](${autoLoginUrl})\n\n`
            }
        }
        message += '\n'

        const inlineKeyboard: InlineKeyboard = []
        const maxOrdersPerPage = 8

        orders.slice(0, maxOrdersPerPage).forEach((order, index) => {
            const date = new Date(order.created_at).toLocaleDateString('id-ID', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            })
            const time = new Date(order.created_at).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit'
            })

            let productName = 'Unknown Product'
            if (order.order_items && order.order_items.length > 0) {
                productName = order.order_items[0].product_name || order.order_items[0].products?.name || productName
            } else if (order.metadata?.product_name) {
                productName = order.metadata.product_name
            }

            const displayName = productName.length > 20 ? productName.substring(0, 20) + '...' : productName
            const statusEmoji = MessagingHandler.getOrderStatusEmoji(order.status)
            const orderId = order.id.slice(-8).toUpperCase()

            message += `${index + 1}. *${displayName}*\n`
            message += ` ID: \`${orderId}\` • ${date} ${time}\n`
            message += ` ${order.total_amount.toLocaleString('id-ID')} • ${statusEmoji} ${order.status}\n\n`

            const rowIndex = Math.floor(index / 3)
            if (!inlineKeyboard[rowIndex]) {
                inlineKeyboard[rowIndex] = []
            }

            inlineKeyboard[rowIndex].push({
                text: `${index + 1}`,
                callback_data: `order_detail_${index}`
            })
        })

        if (orders.length > maxOrdersPerPage) {
            message += `\n_Menampilkan ${maxOrdersPerPage} dari ${orders.length} transaksi_\n`
        }

        if (manager.botSlug && manager.botId) {
            const tokenResult = await generateAutoLoginToken(
                telegramUserId,
                manager.botId,
                manager.botSlug,
                5
            )

            if (tokenResult.success && tokenResult.token) {
                const baseUrl = process.env.NEXT_PUBLIC_APP_URL || ''
                const autoLoginUrl = buildAutoLoginUrl(baseUrl, tokenResult.token)
                inlineKeyboard.push([{ text: ' Buka Web Store', url: autoLoginUrl }])
            }
        }

        inlineKeyboard.push([
            { text: 'Refresh', callback_data: 'refresh_orders' },
            { text: 'Menu', callback_data: 'back_to_menu' }
        ])

        manager.userOrderHistory.set(user.id, orders.slice(0, maxOrdersPerPage))

        if (ctx.callbackQuery && ctx.callbackQuery.message) {
            try {
                await ctx.editMessageText(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            } catch (_error) {
                logger.dev('Could not edit message, sending new one')
                await ctx.reply(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            }
        } else {
            await ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: inlineKeyboard
                }
            })
        }
    } catch (error) {
        logger.error(' [Bot] Error in handleMyOrders:', error)
        logger.error(' [Bot] Error details:', {
            name: error instanceof Error ? error.name : 'Unknown',
            message: error instanceof Error ? error.message : 'Unknown error',
            stack: error instanceof Error ? error.stack : undefined
        })
        MessagingHandler.sendOrEditMessage(ctx, ' Gagal memuat riwayat pesanan. Silakan coba lagi.')
    }
}
