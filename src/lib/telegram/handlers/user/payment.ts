import { logger } from '@/lib/logger'
import { TelegramBotManager } from '../..'
import type { DbProduct, DbVariant } from '../../types'
import { checkTransactionLimits } from '@/middleware/transactionLimits'
import { getInternalApiUrl } from '@/lib/url-utils'
import { initSupabaseQueryBuilder } from '@/lib/supabase-query-builder'

export async function processBalancePayment(
    telegramUserId: number,
    product: DbProduct,
    variant: DbVariant | null,
    quantity: number,
    total: number,
    manager: TelegramBotManager,
    reservedAccountIds?: string[]
): Promise<{
    success: boolean
    balance_before?: number
    balance_after?: number
    error?: string
    limit_exceeded?: boolean
    upgrade_required?: boolean
}> {
    try {
        logger.dev('[Bot] Processing balance payment:', {
            telegramUserId,
            productId: product.id,
            quantity,
            total,
            reservedAccountIds_count: reservedAccountIds?.length || 0
        })

        const qb = initSupabaseQueryBuilder()
        const botLookup = await qb.getBotByToken(manager.config.token)
        const bot = botLookup.data

        if (bot?.user_id) {
            const limitCheck = await checkTransactionLimits(bot.user_id)

            if (!limitCheck.allowed) {
                logger.warn(' [Bot] Transaction limit exceeded:', limitCheck)
                return {
                    success: false,
                    error: limitCheck.message,
                    limit_exceeded: true,
                    upgrade_required: limitCheck.upgrade_required
                }
            }

            logger.dev('[Bot] Transaction limits OK:', {
                current: limitCheck.current_usage,
                limit: limitCheck.limit,
                remaining: limitCheck.remaining
            })
        }

        const botId = await manager.getBotId()
        if (!botId) {
            logger.error(' [Bot] Cannot process payment: bot_id not found')
            return {
                success: false,
                error: 'Bot configuration error'
            }
        }

        const response = await fetch(getInternalApiUrl('/api/orders/create-balance-order'), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                telegram_user_id: telegramUserId,
                bot_id: botId,
                product_id: product.id,
                variant_id: variant?.id || null,
                quantity: quantity,
                total_amount: total,
                payment_method: 'balance',
                reserved_account_ids: reservedAccountIds || []
            })
        })

        const data = await response.json()

        if (!response.ok || !data.success) {
            throw new Error(data.error || 'Failed to process balance payment')
        }

        logger.dev('[Bot] Balance payment successful:', data)

        return {
            success: true,
            balance_before: data.balance_before,
            balance_after: data.balance_after
        }
    } catch (error) {
        logger.error(' [Bot] Balance payment error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error'
        }
    }
}
