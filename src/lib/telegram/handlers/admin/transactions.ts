import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbBalanceTransaction } from '../../types'
import { postInternalApi, requireAdminAccess, trySetLoadingState } from './shared'

async function handleAdminTransactions(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager)
        if (!telegramId) {
            return
        }

        const transactionsData = await postInternalApi<{ success: boolean; data?: DbBalanceTransaction[]; total?: number }>(manager, '/api/transactions', 10)
        let message = '*TRANSACTION MANAGEMENT*\n\n'

        if (transactionsData.success && (transactionsData.data?.length ?? 0) > 0) {
            message += `Total: ${transactionsData.total || 0} transaksi\n\n`

            const transactions = transactionsData.data || []
            transactions.slice(0, 5).forEach((tx: DbBalanceTransaction, index: number) => {
                const amount = Number(tx.amount)
                const type = tx.type || 'debit'
                const refType = tx.reference_type || 'order'
                const date = new Date(tx.created_at).toLocaleDateString('id-ID', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric'
                })
                const typeDisplay = type === 'credit' ? ' Credit' :
                    type === 'debit' ? ' Debit' :
                        ' Refund'

                message += `${index + 1}. ${refType.toUpperCase()}\n`
                message += ` Rp ${amount.toLocaleString('id-ID')}\n`
                message += ` ${typeDisplay} • ${date}\n\n`
            })
        } else {
            message += 'Tidak ada transaksi ditemukan.'
        }

        const keyboard = [
            ['Refresh Transactions', ' Kembali ke Menu Utama']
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
        logger.error('Error in handleAdminTransactions:', error)
        ctx.reply(' Gagal memuat data transaksi.')
    }
}

async function handleAdminTransactionsEdit(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit')
        if (!telegramId) {
            return
        }

        await trySetLoadingState(ctx, ' Loading data transaksi...')
        const transactionsData = await postInternalApi<{ success: boolean; data?: DbBalanceTransaction[]; total?: number }>(manager, '/api/transactions', 10)

        let message = '*TRANSACTION MANAGEMENT*\n\n'
        if (transactionsData.success && (transactionsData.data?.length ?? 0) > 0) {
            message += `Total: ${transactionsData.total || 0} transaksi\n\n`

            const transactions = transactionsData.data || []
            transactions.slice(0, 5).forEach((tx: DbBalanceTransaction, index: number) => {
                const amount = Number(tx.amount)
                const type = tx.type || 'debit'
                const refType = tx.reference_type || 'order'
                const date = new Date(tx.created_at).toLocaleDateString('id-ID', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric'
                })
                const typeDisplay = type === 'credit' ? ' Credit' :
                    type === 'debit' ? ' Debit' :
                        ' Refund'

                message += `${index + 1}. ${refType.toUpperCase()}\n`
                message += ` Rp ${amount.toLocaleString('id-ID')}\n`
                message += ` ${typeDisplay} • ${date}\n\n`
            })
        } else {
            message += 'Tidak ada transaksi ditemukan.'
        }

        await ctx.editMessageText(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: [[
                    { text: 'Refresh', callback_data: 'admin_transactions' },
                    { text: ' Kembali', callback_data: 'admin_back_main' }
                ]]
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminTransactionsEdit:', error)
        try {
            await ctx.editMessageText(' Gagal memuat data transaksi.')
        } catch (_e) {
            ctx.reply(' Gagal memuat data transaksi.')
        }
    }
}

export {
    handleAdminTransactions,
    handleAdminTransactionsEdit
}
