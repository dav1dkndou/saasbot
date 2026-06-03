import { logger } from '@/lib/logger'
import { SupabaseClient } from '@supabase/supabase-js'

const BOT_LOG_PREFIX = ' [Bot]'

const EMPTY_BOT_IDENTITY = {
    botId: null,
    botSlug: null
} as const

function maskToken(token: string): string {
    return `${token.substring(0, 10)}...`
}

function isDuplicateBotTokenError(error: { code?: string; details?: string | null }): boolean {
    return error.code === 'PGRST116' && typeof error.details === 'string' && error.details.includes('2 rows')
}

export async function loadBotIdentity(
    db: SupabaseClient,
    token: string
): Promise<{ botId: string | null; botSlug: string | null }> {
    try {
        const { data: bot, error } = await db.from('bots').select('id, slug').eq('telegram_token', token).single()

        if (error) {
            if (isDuplicateBotTokenError(error)) {
                logger.error(`${BOT_LOG_PREFIX} CRITICAL: Duplicate bot tokens found! Please run fix-duplicate-bot-tokens.sql migration`)
                logger.error(`${BOT_LOG_PREFIX} Token:`, maskToken(token))
            } else {
                logger.error(`${BOT_LOG_PREFIX} Failed to get bot_id:`, error)
            }
            return EMPTY_BOT_IDENTITY
        }

        if (!bot) {
            logger.error(`${BOT_LOG_PREFIX} Bot not found for token:`, maskToken(token))
            return EMPTY_BOT_IDENTITY
        }

        logger.dev(`[Bot] Bot ID initialized: ${bot.id}, Slug: ${bot.slug}`)
        return { botId: bot.id, botSlug: bot.slug }
    } catch (error) {
        logger.error(`${BOT_LOG_PREFIX} Error initializing bot_id:`, error)
        return EMPTY_BOT_IDENTITY
    }
}
