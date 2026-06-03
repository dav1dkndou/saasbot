import { logger } from '@/lib/logger'
import { getProfileId } from '@/lib/profile-utils'
import { initSupabaseQueryBuilder } from '@/lib/supabase-query-builder'
import { getInternalApiUrl } from '@/lib/url-utils'
import type { UsageType } from './types'

const BOT_USAGE_LOG_PREFIX = ' [BotUsage]'
const BOT_USAGE_TRACK_ENDPOINT = '/api/bot-usage/track'

function createUsageMetadata(
    metadata: Record<string, unknown>,
    telegramUserId: string,
    botOwnerId: string
): Record<string, unknown> {
    return {
        ...metadata,
        telegram_user_id: telegramUserId,
        bot_owner_id: botOwnerId,
        timestamp: new Date().toISOString()
    }
}

function createUsagePayload(
    botId: string,
    botOwnerProfileId: string,
    botOwnerId: string,
    usageType: UsageType,
    count: number,
    telegramUserId: string,
    metadata: Record<string, unknown>
): Record<string, unknown> {
    return {
        bot_id: botId,
        user_id: botOwnerProfileId,
        usage_type: usageType,
        quantity: count,
        metadata: createUsageMetadata(metadata, telegramUserId, botOwnerId)
    }
}

export async function trackBotUsage(
    botToken: string,
    telegramUserId: string,
    usageType: UsageType,
    count: number = 1,
    metadata: Record<string, unknown> = {}
): Promise<void> {
    try {
        const qb = initSupabaseQueryBuilder()
        const botLookup = await qb.getBotByToken(botToken)
        const bot = botLookup.data

        if (!bot) {
            logger.warn('[BotUsage] Bot not found for token tracking')
            return
        }

        const botOwnerProfileId = await getProfileId(bot.user_id)
        const payload = createUsagePayload(
            bot.id,
            botOwnerProfileId,
            bot.user_id,
            usageType,
            count,
            telegramUserId,
            metadata
        )

        const response = await fetch(getInternalApiUrl(BOT_USAGE_TRACK_ENDPOINT), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        })

        if (!response.ok) {
            const errorText = await response.text()
            logger.error(`${BOT_USAGE_LOG_PREFIX} Failed to track usage:`, errorText)
        } else {
            logger.dev(
                `[BotUsage] Tracked: ${usageType} for telegram user ${telegramUserId} (charged to bot owner ${botOwnerProfileId})`
            )
        }
    } catch (error) {
        logger.error(`${BOT_USAGE_LOG_PREFIX} Error tracking usage:`, error)
    }
}
