import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server'
import { createTelegramBot } from '@/lib/telegram'
import { initSupabaseQueryBuilder } from '@/lib/supabase-query-builder'
import { getBaseUrl } from '@/lib/url-utils';
import { withEndpointMetrics, measureSupabaseQuery } from '@/lib/observability/endpoint-metrics';
import type { UserFromGetMe } from '@telegraf/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function buildFallbackBotInfo(token: string, botName: string, botUsername?: string | null): UserFromGetMe | null {
  const numericId = Number.parseInt(token.split(':')[0] || '', 10)
  if (!Number.isFinite(numericId)) {
    return null
  }

  const normalizedUsername = (botUsername || '')
    .replace(/^@/, '')
    .trim()

  const safeUsername = normalizedUsername || `bot_${numericId}`

  return {
    id: numericId,
    is_bot: true as const,
    first_name: botName || 'Saasbot',
    username: safeUsername,
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false
  }
}

export async function POST(request: NextRequest) {
  return withEndpointMetrics('api.telegram.webhook.POST', async () => {
    const startTime = Date.now()

    try {
      logger.dev('[Webhook] Received POST request')

      const body = await request.json()
      logger.dev('[Webhook] Body parsed:', {
        update_id: body.update_id,
        has_message: !!body.message,
        has_callback: !!body.callback_query,
        message_text: body.message?.text?.substring(0, 50)
      })

      const url = new URL(request.url)
      const botToken = url.searchParams.get('token')
      logger.dev('[Webhook] Token from URL:', botToken ? `...${botToken.slice(-10)}` : 'MISSING')

      if (!botToken) {
        logger.error('[Webhook] ERROR: Bot token required')
        return NextResponse.json({ success: false, error: 'Bot token required' }, { status: 400 })
      }

      logger.dev('[Webhook] Looking up bot in database...')
      const qb = initSupabaseQueryBuilder()
      const botLookup = await measureSupabaseQuery('bots', () => qb.getActiveBotByToken(botToken))
      const botData = botLookup.data
      const botError = botLookup.error

      if (botError) {
        logger.error('[Webhook] Database error looking up bot:', {
          token: botToken.slice(-10),
          error: botError
        })
        return NextResponse.json({ success: false, error: 'Database error' }, { status: 500 })
      }

      if (!botData) {
        logger.warn('[Webhook] Bot not found or inactive:', { token: botToken.slice(-10) })
        return NextResponse.json({ success: false, error: 'Bot not found or inactive' }, { status: 404 })
      }

      logger.dev('[Webhook] Bot found:', {
        id: botData.id,
        name: botData.name,
        status: botData.status
      })

      logger.dev('[Webhook] Creating bot instance...')
      const bot = createTelegramBot({
        token: botToken,
        webhookUrl: `${getBaseUrl()}/api/telegram/webhook?token=${botToken}`
      })

      logger.dev('[Webhook] Processing update...')
      const botInstance = bot.getBotInstance()

      const telegramBot = botInstance as typeof botInstance & { botInfo?: unknown }
      if (!telegramBot.botInfo) {
        const fallbackBotInfo = buildFallbackBotInfo(botToken, botData.name, botData.username)
        if (fallbackBotInfo) {
          telegramBot.botInfo = fallbackBotInfo
          logger.dev('[Webhook] Seeded fallback botInfo for update processing')
        }
      }

      await botInstance.handleUpdate(body)

      const duration = Date.now() - startTime
      logger.dev('[Webhook] Update processed successfully in', duration, 'ms')

      return NextResponse.json({ ok: true })
    } catch (error) {
      const duration = Date.now() - startTime
      logger.error('[Webhook] ERROR after', duration, 'ms:', {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      })
      return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
    }
  })
}

export async function GET() {
  logger.dev('[Webhook] Health check requested')
  return NextResponse.json({
    status: 'Telegram webhook endpoint is running',
    timestamp: new Date().toISOString()
  })
}
