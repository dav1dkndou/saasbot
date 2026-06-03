import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { supabase } from '@/lib/supabase'
import { MessagingHandler } from '../messaging.handler'
import { createSafeCredentialDisplay } from '@/lib/security-utils'
import type { DbOrder, DbOrderItem } from '../../types'

export async function showOrderDetailInline(ctx: Context, order: DbOrder) {
    try {
        logger.dev('[Bot] Showing order detail:', order.id)

        let message = ''
        message += ' *DETAIL TRANSAKSI*\n\n'
        const orderId = order.id.slice(-8).toUpperCase()
        message += `ID: \`${orderId}\`\n`
        message += `Tanggal: ${new Date(order.created_at).toLocaleString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        })}\n`
        message += `Total: Rp ${order.total_amount.toLocaleString('id-ID')}\n`
        message += `Metode: ${order.payment_method?.toUpperCase() || 'QRIS'}\n`
        message += `Status: ${MessagingHandler.getOrderStatusEmoji(order.status)} ${order.status.toUpperCase()}\n\n`

        if (order.order_items && order.order_items.length > 0) {
            message += `*Produk:*\n`
            order.order_items.forEach((item: DbOrderItem, index: number) => {
                const productName = item.product_name || item.products?.name || 'Unknown Product'
                message += `${index + 1}. ${productName}\n`
                message += ` Qty: ${item.quantity} × Rp ${item.price?.toLocaleString('id-ID') || '0'}\n`
            })
            message += '\n'
        } else if (order.metadata?.product_name) {
            message += `*Produk:* ${order.metadata.product_name}\n`
            if (order.metadata?.quantity) {
                message += `Qty: ${order.metadata.quantity}\n`
            }
            message += '\n'
        }

        if (order.status === 'confirmed' && order.payment_status === 'paid') {
            let hasAccountDetails = false

            if (order.order_items && order.order_items.length > 0) {
                for (const item of order.order_items) {
                    if (item.products?.product_type === 'digital') {
                        const { data: accountData, error: accountError } = await supabaseServiceRole.from('product_accounts').select('email, password').eq('order_id', order.id).eq('status', 'used').limit(1).single()

                        if (!accountError && accountData) {
                            const safeDisplay = createSafeCredentialDisplay(accountData.email, accountData.password)

                            const escapeMarkdown = (text: string) => {
                                return text.replace(/[_*[\]()~`>#+=|{}.!-]/g, '\\$&')
                            }

                            message += `*Detail Akun:*\n`
                            message += `Email: \`${safeDisplay.copyableEmail}\`\n`
                            message += `Password: ${escapeMarkdown(safeDisplay.displayPassword)}\n`
                            message += `\nCopy Password:\n\`${safeDisplay.copyablePassword}\`\n\n`
                            message += `_Simpan detail akun ini dengan aman_\n`
                            hasAccountDetails = true
                            break
                        }
                    }
                }
            }

            if (!hasAccountDetails) {
                message += ` Pesanan berhasil dikonfirmasi\n`
            }
        } else if (order.status === 'pending') {
            message += ` Pesanan sedang diproses\n`
        }

        const inlineKeyboard = [
            [
                { text: ' Kembali', callback_data: 'refresh_orders' },
                { text: ' Menu', callback_data: 'back_to_menu' }
            ]
        ]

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
    } catch (error) {
        logger.error(' [Bot] Error in showOrderDetailInline:', error)
        ctx.reply(' Gagal memuat detail order.')
    }
}

export async function handleOrderDetail(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    try {
        const user = ctx.from
        if (!user) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        logger.dev('[Bot] Order detail requested:', buttonText)

        const orderIndexMatch = buttonText.match(/ (\d+)\./)
        if (!orderIndexMatch) {
            ctx.reply(' Format order tidak valid.')
            return
        }

        const orderIndex = parseInt(orderIndexMatch[1]) - 1
        const userOrders = manager.userOrderHistory.get(user.id)

        if (!userOrders || orderIndex < 0 || orderIndex >= userOrders.length) {
            ctx.reply(' Order tidak ditemukan. Silakan refresh riwayat.')
            return
        }

        const order = userOrders[orderIndex]
        logger.dev('[Bot] Found order for detail:', order.id)

        let message = ' *DETAIL TRANSAKSI*\n\n'

        message += `*Order ID:* ${order.id}\n`
        message += ` *Tanggal:* ${new Date(order.created_at).toLocaleString('id-ID')}\n`
        message += ` *Total:* Rp ${order.total_amount.toLocaleString('id-ID')}\n`
        message += ` *Metode:* ${order.payment_method?.toUpperCase() || 'Unknown'}\n`
        message += ` *Status:* ${MessagingHandler.getOrderStatusEmoji(order.status)} ${order.status.toUpperCase()}\n\n`

        if (order.order_items && order.order_items.length > 0) {
            message += ` *PRODUK:*\n`
            order.order_items.forEach((item: DbOrderItem, index: number) => {
                const productName = item.product_name || item.products?.name || 'Unknown Product'
                message += `${index + 1}. ${productName}\n`
                message += ` Qty: ${item.quantity}\n`
                message += ` Harga: Rp ${item.price?.toLocaleString('id-ID') || '0'}\n`

                if (item.products?.product_type) {
                    message += ` Jenis: ${item.products.product_type}\n`
                }
            })
            message += '\n'
        } else if (order.metadata?.product_name) {
            message += ` *PRODUK:* ${order.metadata.product_name}\n`
            if (order.metadata?.quantity) {
                message += ` *Qty:* ${order.metadata.quantity}\n`
            }
            message += '\n'
        }

        if (order.payment_status) {
            message += ` *Status Pembayaran:* ${order.payment_status.toUpperCase()}\n`
        }

        if (order.status === 'confirmed' && order.payment_status === 'paid') {
            let hasAccountDetails = false

            if (order.order_items && order.order_items.length > 0) {
                for (const item of order.order_items) {
                    if (item.products?.product_type === 'digital') {
                        const { data: accountData, error: accountError } = await supabase.from('product_accounts').select('email, password').eq('order_id', order.id).eq('status', 'used').limit(1).single()

                        if (!accountError && accountData) {
                            const safeDisplay = createSafeCredentialDisplay(accountData.email, accountData.password)

                            message += `\n *DETAIL AKUN:*\n`
                            message += ` *Email:* \`${safeDisplay.copyableEmail}\`\n`
                            message += ` *Password:* ${safeDisplay.displayPassword}\n`
                            message += `\n *Copy Password:*\n`
                            message += `\`${safeDisplay.copyablePassword}\`\n\n`
                            message += `*PENTING:*\n`
                            message += `• Simpan detail akun ini dengan aman\n`
                            message += `• Jangan bagikan kepada orang lain\n`
                            message += `• Ganti password setelah login pertama\n`
                            hasAccountDetails = true
                            break
                        }
                    }
                }
            }

            if (!hasAccountDetails && order.status === 'confirmed') {
                message += `\n *Pesanan berhasil dikonfirmasi*\n`
                message += ` Detail produk telah dikirim\n`
            }
        } else if (order.status === 'pending') {
            message += `\n *Pesanan sedang diproses*\n`
            message += ` Silakan tunggu konfirmasi pembayaran\n`
        }

        if (order.notes) {
            message += `\n *Catatan:* ${order.notes}\n`
        }

        const keyboard = [['Kembali ke Riwayat', 'Belanja Lagi'], ['Kembali ke Menu']]

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error(' [Bot] Error in handleOrderDetail:', error)
        ctx.reply(' Gagal memuat detail order.')
    }
}
