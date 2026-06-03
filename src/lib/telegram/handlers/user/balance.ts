import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { MessagingHandler } from '../messaging.handler'
import type { DbBalanceTransaction } from '../../types'

export async function checkCustomerBalance(
    telegramUserId: number,
    manager: TelegramBotManager
): Promise<{
    success: boolean
    balance: number
    total_spent: number
    customer_id: string | null
    error?: string
}> {
    try {
        const cached = manager.balanceCache.get(telegramUserId)
        if (cached && Date.now() - cached.timestamp < 30000) {
            logger.dev('[Cache] Using cached balance for user:', telegramUserId)
            return {
                success: true,
                balance: cached.balance,
                total_spent: 0,
                customer_id: null
            }
        }

        const botId = await manager.getBotId()
        if (!botId) {
            logger.error(' [Bot] Cannot check balance: bot_id not found')
            return {
                success: false,
                balance: 0,
                total_spent: 0,
                customer_id: null,
                error: 'Bot ID not found'
            }
        }

        logger.dev('[Bot] Checking balance for telegram_user_id:', telegramUserId, 'bot_id:', botId)

        const appUrl = process.env.NEXT_PUBLIC_APP_URL || ''
        const apiUrl = `${appUrl}/api/customers/balance?telegram_user_id=${telegramUserId}&bot_id=${botId}`

        logger.dev('[Bot] Calling API:', apiUrl)

        const response = await fetch(apiUrl, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        })

        logger.dev('[Bot] API Response status:', response.status)

        if (!response.ok) {
            const errorData = await response.json()
            logger.error(' [Bot] API Error:', errorData)
            return {
                success: false,
                balance: 0,
                total_spent: 0,
                customer_id: null,
                error: errorData.error || 'API request failed'
            }
        }

        const result = await response.json()
        logger.dev('[Bot] API Success:', result)

        if (!result.success || !result.data) {
            return {
                success: false,
                balance: 0,
                total_spent: 0,
                customer_id: null,
                error: 'Invalid API response'
            }
        }

        const customerData = result.data

        manager.balanceCache.set(telegramUserId, {
            balance: customerData.balance || 0,
            timestamp: Date.now()
        })
        logger.dev('[Cache] Stored balance for user:', telegramUserId)

        return {
            success: true,
            balance: customerData.balance || 0,
            total_spent: customerData.total_spent || 0,
            customer_id: customerData.customer_id
        }
    } catch (error) {
        logger.error(' [Bot] Error in checkCustomerBalance:', error)
        return {
            success: false,
            balance: 0,
            total_spent: 0,
            customer_id: null,
            error: error instanceof Error ? error.message : 'System error'
        }
    }
}

export async function updateCustomerBalance(
    telegramUserId: number,
    amount: number,
    type: 'credit' | 'debit' | 'purchase' | 'refund',
    description: string,
    referenceType?: string,
    referenceId?: string,
    orderId?: string
): Promise<{
    success: boolean
    new_balance: number
    transaction_id: string | null
    error_message?: string
}> {
    try {
        const { data, error } = await supabaseServiceRole.rpc('update_customer_balance', {
            p_telegram_user_id: telegramUserId,
            p_amount: amount,
            p_type: type,
            p_description: description,
            p_reference_type: referenceType || null,
            p_reference_id: referenceId || null,
            p_order_id: orderId || null
        })

        if (error) {
            logger.error('Error updating customer balance:', error)
            return { success: false, new_balance: 0, transaction_id: null, error_message: error.message }
        }

        if (!data || data.length === 0) {
            return { success: false, new_balance: 0, transaction_id: null, error_message: 'No response from database' }
        }

        const result = data[0]
        return {
            success: result.success,
            new_balance: result.new_balance || 0,
            transaction_id: result.transaction_id,
            error_message: result.error_message
        }
    } catch (error) {
        logger.error('Error in updateCustomerBalance:', error)
        return { success: false, new_balance: 0, transaction_id: null, error_message: 'System error' }
    }
}

export async function handleBalance(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = ctx.from?.id
        logger.dev('[Bot] handleBalance called for telegram_id:', telegramId)

        if (!telegramId) {
            logger.error(' [Bot] No telegram_id found in context')
            MessagingHandler.sendOrEditMessage(ctx, ' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        logger.dev('[Bot] Getting customer balance...')

        const balanceCheck = await checkCustomerBalance(telegramId, manager)
        logger.dev('[Bot] Balance check result:', balanceCheck)

        if (!balanceCheck.success) {
            logger.error(' [Bot] Balance check failed:', balanceCheck.error)

            let errorMessage = ' Gagal memuat informasi saldo.'
            if (balanceCheck.error?.includes('Customer not found')) {
                errorMessage = ' Data customer tidak ditemukan.\n\n Silakan gunakan bot terlebih dahulu dengan mengirim /start'
            } else if (balanceCheck.error?.includes('API request failed')) {
                errorMessage = ' Koneksi ke server bermasalah.\n\nSilakan coba lagi dalam beberapa saat.'
            }

            MessagingHandler.sendOrEditMessage(ctx, errorMessage)
            return
        }

        const balance = balanceCheck.balance
        const totalSpent = balanceCheck.total_spent
        logger.dev('[Bot] Balance retrieved:', { balance, totalSpent })

        logger.dev('[Bot] Getting recent transactions...')

        const appUrl = process.env.NEXT_PUBLIC_APP_URL || ''
        let transactions = []

        try {
            const transactionResponse = await fetch(`${appUrl}/api/customers/balance`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'get_transactions',
                    telegram_user_id: telegramId,
                    limit: 5
                })
            })

            if (transactionResponse.ok) {
                const transactionResult = await transactionResponse.json()
                transactions = transactionResult.data || []
                logger.dev('[Bot] Transactions retrieved:', transactions.length)
            } else {
                logger.warn('[Bot] Failed to get transactions, continuing without them')
            }
        } catch (error) {
            logger.warn('[Bot] Transaction fetch error:', error)
        }

        logger.dev('[Bot] Formatting balance message...')

        let message =
            ` *INFORMASI SALDO*\n\n` +
            ` Saldo Tersedia: Rp ${balance.toLocaleString('id-ID')}\n` +
            ` Total Pembelian: Rp ${totalSpent.toLocaleString('id-ID')}\n\n`

        if (transactions && transactions.length > 0) {
            message += ` *TRANSAKSI TERAKHIR:*\n\n`

            transactions.forEach((tx: DbBalanceTransaction) => {
                const date = new Date(tx.created_at).toLocaleDateString('id-ID')
                const time = new Date(tx.created_at).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit'
                })

                let emoji = ''
                switch (tx.type) {
                    case 'credit':
                    case 'refund':
                        emoji = ''
                        break
                    case 'debit':
                    case 'purchase':
                        emoji = ''
                        break
                    default:
                        emoji = ''
                }

                message += `${emoji} ${tx.description}\n`
                message += ` ${tx.type === 'credit' || tx.type === 'refund' ? '+' : '-'}Rp ${tx.amount.toLocaleString('id-ID')}\n`
                message += ` ${date} ${time}\n\n`
            })
        } else {
            message += ` *TRANSAKSI TERAKHIR:*\n\n`
            message += `Belum ada transaksi\n\n`
        }

        message += `Hubungi admin untuk top up saldo`

        const keyboard = [
            ['Top Up Saldo', 'Riwayat Lengkap'],
            ['Hubungi Admin', 'Kembali ke Menu']
        ]

        logger.dev('[Bot] Sending balance message to user...')

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })

        logger.dev('[Bot] Balance message sent successfully')
    } catch (error) {
        logger.error(' [Bot] Error in handleBalance:', error)
        logger.error(' [Bot] Error stack:', error instanceof Error ? error.stack : 'No stack trace')

        const errorMessage =
            ' Gagal memuat informasi saldo.\n\n' +
            ' Error details: ' +
            (error instanceof Error ? error.message : 'Unknown error') +
            '\n\n' +
            ' Silakan coba lagi atau hubungi admin.'

        MessagingHandler.sendOrEditMessage(ctx, errorMessage)
    }
}

export async function handleBalanceHistory(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = ctx.from?.id
        if (!telegramId) {
            MessagingHandler.sendOrEditMessage(ctx, ' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        const botId = await manager.getBotId()
        if (!botId) {
            logger.error(' [Bot] Cannot load balance history: bot_id not found')
            MessagingHandler.sendOrEditMessage(ctx, ' Terjadi kesalahan sistem.')
            return
        }

        const { data: customer } = await supabaseServiceRole.from('customers').select('id').eq('telegram_id', telegramId).eq('bot_id', botId).single()

        if (!customer) {
            MessagingHandler.sendOrEditMessage(ctx, ' Data customer tidak ditemukan.')
            return
        }

        const { data: transactions, error } = await supabaseServiceRole
            .from('customer_balance_transactions')
            .select('*')
            .eq('customer_id', customer.id)
            .order('created_at', { ascending: false })
            .limit(20)

        if (error) {
            logger.error(' [Bot] Error loading transactions:', error)
            MessagingHandler.sendOrEditMessage(ctx, ' Gagal memuat riwayat transaksi.')
            return
        }

        let message = ` *RIWAYAT SALDO LENGKAP*\n\n`

        if (!transactions || transactions.length === 0) {
            message += ` Belum ada transaksi saldo\n\n`
            message += ` Mulai berbelanja atau top up saldo untuk melihat riwayat`
        } else {
            message += ` ${transactions.length} transaksi terakhir:\n\n`

            transactions.forEach(tx => {
                const date = new Date(tx.created_at).toLocaleDateString('id-ID')
                const time = new Date(tx.created_at).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit'
                })

                let emoji = ''
                let sign = ''
                switch (tx.type) {
                    case 'credit':
                        emoji = ''
                        sign = '+'
                        break
                    case 'refund':
                        emoji = ''
                        sign = '+'
                        break
                    case 'debit':
                        emoji = ''
                        sign = '-'
                        break
                    case 'purchase':
                        emoji = ''
                        sign = '-'
                        break
                    default:
                        emoji = ''
                        sign = ''
                }

                message += `${emoji} *${tx.description}*\n`
                message += ` ${sign}Rp ${tx.amount.toLocaleString('id-ID')}\n`
                message += ` Saldo: Rp ${tx.balance_after.toLocaleString('id-ID')}\n`
                message += ` ${date} ${time}\n\n`
            })
        }

        const keyboard = [[' Cek Saldo', ' Hubungi Admin'], [' Kembali ke Menu']]

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error('Error in handleBalanceHistory:', error)
        MessagingHandler.sendOrEditMessage(ctx, ' Gagal memuat riwayat saldo.')
    }
}
