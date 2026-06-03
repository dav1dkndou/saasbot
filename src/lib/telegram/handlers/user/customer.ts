import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'

export async function saveCustomerData(ctx: Context, manager: TelegramBotManager) {
    try {
        const user = ctx.from
        if (!user) return

        const cached = manager.customerDataCache.get(user.id)
        const now = Date.now()

        if (cached && now - cached.timestamp < manager.CACHE_DURATION) {
            logger.dev(` [Bot] Skipping customer save (cached): ${user.id}`)
            return
        }

        const botId = await manager.getBotId()
        if (!botId) {
            logger.error(' [Bot] Cannot save customer: bot_id not found')
            return
        }

        logger.dev(`[Bot] Saving customer data for Telegram ID: ${user.id}, Bot ID: ${botId}`)

        const customerData = {
            bot_id: botId,
            telegram_id: user.id,
            username: user.username || null,
            first_name: user.first_name,
            last_name: user.last_name || null,
            language_code: user.language_code || 'id',
            last_interaction: new Date().toISOString(),
            status: 'active',
            updated_at: new Date().toISOString()
        }

        void (async () => {
            try {
                const { error } = await supabaseServiceRole
                    .from('customers')
                    .upsert(customerData, {
                        onConflict: 'telegram_id,bot_id',
                        ignoreDuplicates: false
                    })
                    .select()

                if (error) {
                    logger.error(' [Bot] Error saving customer:', error)
                } else {
                    logger.dev(`[Bot] Customer data saved successfully for: ${user.first_name}`)

                    try {
                        await trackCustomerInteraction(user.id, botId)
                    } catch (err) {
                        logger.error(' [Bot] Failed to track interaction:', err)
                    }
                }
            } catch (err) {
                logger.error(' [Bot] Error in customer upsert:', err)
            }
        })()

        manager.customerDataCache.set(user.id, { saved: true, timestamp: now })
    } catch (error) {
        logger.error(' [Bot] Error in saveCustomerData:', error)
    }
}

export async function trackCustomerInteraction(telegramId: number, botId: string) {
    try {
        await supabaseServiceRole
            .from('customers')
            .update({
                last_interaction: new Date().toISOString(),
                updated_at: new Date().toISOString()
            })
            .eq('telegram_id', telegramId)
            .eq('bot_id', botId)

        logger.dev(`[Bot] Customer interaction tracked for: ${telegramId}, Bot: ${botId}`)
    } catch (error) {
        logger.error(' [Bot] Error tracking customer interaction:', error)
    }
}

export async function trackUsage(
    ctx: Context,
    usageType: 'message_sent' | 'message_received' | 'api_call' | 'webhook_call' | 'order_processed' | 'product_delivered',
    metadata: Record<string, unknown> = {},
    manager: TelegramBotManager
) {
    const userId = ctx.from?.id
    if (!userId) return

    const trackingKey = `${userId}_${usageType}`
    const now = Date.now()
    const lastTracked = manager.lastTrackingTime.get(trackingKey)

    if (lastTracked && now - lastTracked < manager.TRACKING_DEBOUNCE) {
        logger.dev(` [Bot] Skipping tracking (debounced): ${usageType} for user ${userId}`)
        return
    }

    manager.lastTrackingTime.set(trackingKey, now)

    manager.trackBotUsage(manager.config.token, userId.toString(), usageType, 1, metadata).catch(err => {
        logger.error(' [Bot] Failed to track usage:', err)
    })
}

export async function updateCustomerStats(telegramId: number, manager: TelegramBotManager) {
    try {
        const botId = await manager.getBotId()
        if (!botId) {
            logger.error(' [Bot] Cannot update stats: bot_id not found')
            return
        }

        const { data: stats } = await supabaseServiceRole
            .from('orders')
            .select('total_amount, stores!inner(bot_id)')
            .eq('telegram_user_id', telegramId)
            .eq('stores.bot_id', botId)
            .eq('payment_status', 'paid')

        const totalOrders = stats?.length || 0
        const totalSpent = stats?.reduce((sum, order) => sum + Number(order.total_amount), 0) || 0

        await supabaseServiceRole
            .from('customers')
            .update({
                total_orders: totalOrders,
                total_spent: totalSpent,
                last_interaction: new Date().toISOString()
            })
            .eq('telegram_id', telegramId)
            .eq('bot_id', botId)

        logger.dev(`[Bot] Customer stats updated for telegram_id: ${telegramId}, bot_id: ${botId}`)
    } catch (error) {
        logger.error('Error updating customer stats:', error)
    }
}
