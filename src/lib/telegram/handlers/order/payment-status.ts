import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { getInternalApiUrl } from '@/lib/url-utils'

export async function handleCheckPaymentStatusFromKeyboard(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id
        if (!telegramUserId) {
            await ctx.reply(' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        manager.pendingPayments = manager.pendingPayments || new Map()
        const paymentInfo = manager.pendingPayments.get(telegramUserId)

        if (!paymentInfo) {
            await ctx.reply(' Tidak ada pembayaran pending untuk dicek.')
            return
        }

        const tempMessage = await ctx.reply(' Mengecek status pembayaran...')

        let isProductOrder = paymentInfo.transaction_type === 'product_purchase' || paymentInfo.order_id
        let isBalanceTopup = paymentInfo.transaction_type === 'balance_topup'

        if (!isProductOrder && !isBalanceTopup && paymentInfo.ref_id) {
            if (paymentInfo.ref_id.startsWith('ORDER-')) {
                isProductOrder = true
            } else if (paymentInfo.ref_id.startsWith('TOPUP-')) {
                isBalanceTopup = true
            }
        }

        if (isProductOrder) {
            const autoProcessResponse = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    invoice: paymentInfo.invoice
                })
            })

            const autoProcessData = await autoProcessResponse.json()

            if (autoProcessResponse.ok && autoProcessData.success) {
                manager.pendingPayments.delete(telegramUserId)
                await ctx.telegram.deleteMessage(ctx.chat!.id, tempMessage.message_id)
                await ctx.reply(' Pembayaran berhasil! Produk sedang diproses...')
                return
            }
        }

        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.VERCEL_URL
        if (!baseUrl) {
            throw new Error('No APP URL configured - set NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_BASE_URL, or VERCEL_URL')
        }

        const isSekalipayInvoice = paymentInfo.invoice?.startsWith('SPY')
        if (isSekalipayInvoice) {
            logger.dev('[Bot] Sekalipay invoice detected, skipping sakurupiah fallback')
            await ctx.telegram.deleteMessage(ctx.chat!.id, tempMessage.message_id)
            await ctx.reply(' Pembayaran masih dalam proses. Silakan tunggu...')
            return
        }

        const endpoint = isProductOrder ? `${baseUrl.replace(/\/$/, '')}/api/orders/check-status-sakurupiah` : `${baseUrl.replace(/\/$/, '')}/api/topup/check-status-sakurupiah`

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                invoice: paymentInfo.invoice,
                telegram_user_id: telegramUserId
            })
        })

        const data = await response.json()

        await ctx.telegram.deleteMessage(ctx.chat!.id, tempMessage.message_id)

        if (!response.ok || !data.success) {
            await ctx.reply(' Gagal mengecek status pembayaran. Silakan coba lagi.')
            return
        }

        if (data.payment_status === 'completed') {
            manager.pendingPayments.delete(telegramUserId)

            if (isProductOrder && data.order_details) {
                await ctx.reply(' Pembayaran berhasil! Produk sedang diproses...')
            } else {
                await ctx.reply(' Pembayaran berhasil! Saldo telah ditambahkan.')
            }
        } else if (data.payment_status === 'pending' || data.payment_status === 'waiting') {
            const amount = data.amount ? `Rp ${data.amount.toLocaleString('id-ID')}` : 'N/A'
            await ctx.reply(` Status masih ${data.payment_status.toUpperCase()} (${amount}). Silakan tunggu atau lakukan pembayaran.`)
        } else {
            manager.pendingPayments.delete(telegramUserId)
            await ctx.reply(` Pembayaran ${data.payment_status.toUpperCase()}. Silakan buat invoice baru.`)
        }
    } catch (error) {
        logger.error('Error in handleCheckPaymentStatusFromKeyboard:', error)
        await ctx.reply(' Gagal mengecek status pembayaran.')
    }
}
