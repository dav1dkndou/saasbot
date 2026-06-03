import { Context, Telegraf } from 'telegraf'

export type UsageType =
    | 'message_sent'
    | 'message_received'
    | 'api_call'
    | 'webhook_call'
    | 'order_processed'
    | 'product_delivered'

export type BotUsageTracker = (
    botToken: string,
    telegramUserId: string,
    usageType: UsageType,
    count?: number,
    metadata?: Record<string, unknown>
) => Promise<void>

export interface StandardReplyKeyboard {
    keyboard: string[][]
    resize_keyboard: true
}

export type TelegramMe = Awaited<ReturnType<Telegraf<Context>['telegram']['getMe']>>
