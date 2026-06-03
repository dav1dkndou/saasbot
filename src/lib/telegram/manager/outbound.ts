import { logger } from '@/lib/logger'
import { Context, Telegraf } from 'telegraf'
import type { BotUsageTracker, TelegramMe } from './types'

type OrderConfirmationData = { id: string; total_amount: number; created_at: string; status: string }
type PaymentReminderData = { id: string; total_amount: number }
type ChatId = string | number

const MARKDOWN_PARSE_MODE = 'Markdown' as const

function shortOrderId(id: string): string {
    return id.slice(-8)
}

function buildOrderConfirmationMessage(orderData: OrderConfirmationData): string {
    return (
        ` *PESANAN BERHASIL DIKONFIRMASI*\n\n` +
        `Order ID: #${shortOrderId(orderData.id)}\n` +
        ` Total: Rp ${orderData.total_amount.toLocaleString('id-ID')}\n` +
        ` Tanggal: ${new Date(orderData.created_at).toLocaleString('id-ID')}\n` +
        `Status: ${orderData.status.toUpperCase()}\n\n` +
        ` Pembayaran telah diterima\n` +
        ` Pesanan sedang diproses\n\n` +
        `Terima kasih! `
    )
}

function buildPaymentReminderMessage(orderData: PaymentReminderData): string {
    return (
        ` *PENGINGAT PEMBAYARAN*\n\n` +
        `Order ID: #${shortOrderId(orderData.id)}\n` +
        ` Total: Rp ${orderData.total_amount.toLocaleString('id-ID')}\n` +
        ` Status: Menunggu pembayaran\n\n` +
        ` Silakan selesaikan pembayaran Anda\n` +
        ` Hubungi admin jika sudah transfer`
    )
}

async function trackOutboundUsage(
    tracker: BotUsageTracker,
    botToken: string,
    chatId: ChatId,
    metadata: Record<string, unknown>
): Promise<void> {
    await tracker(botToken, chatId.toString(), 'message_sent', 1, {
        ...metadata,
        chat_id: chatId
    })
}

export async function sendOrderConfirmation(
    bot: Telegraf<Context>,
    telegramId: number,
    orderData: OrderConfirmationData
): Promise<void> {
    try {
        const message = buildOrderConfirmationMessage(orderData)

        await bot.telegram.sendMessage(telegramId, message, {
            parse_mode: MARKDOWN_PARSE_MODE
        })
    } catch (error) {
        logger.error('Error sending order confirmation:', error)
    }
}

export async function sendPaymentReminder(
    bot: Telegraf<Context>,
    telegramId: number,
    orderData: PaymentReminderData
): Promise<void> {
    try {
        const message = buildPaymentReminderMessage(orderData)

        await bot.telegram.sendMessage(telegramId, message, {
            parse_mode: MARKDOWN_PARSE_MODE
        })
    } catch (error) {
        logger.error('Error sending payment reminder:', error)
    }
}

export async function sendMessage(
    bot: Telegraf<Context>,
    botToken: string,
    chatId: ChatId,
    message: string,
    tracker: BotUsageTracker
): Promise<void> {
    try {
        await bot.telegram.sendMessage(chatId, message)
        await trackOutboundUsage(tracker, botToken, chatId, { message_length: message.length })
    } catch (error) {
        logger.error('Failed to send message:', error)
    }
}

export async function sendPhoto(
    bot: Telegraf<Context>,
    botToken: string,
    chatId: ChatId,
    photo: string,
    caption: string | undefined,
    tracker: BotUsageTracker
): Promise<void> {
    try {
        await bot.telegram.sendPhoto(chatId, photo, { caption })
        await trackOutboundUsage(tracker, botToken, chatId, {
            type: 'photo',
            caption_length: caption?.length || 0
        })
    } catch (error) {
        logger.error('Failed to send photo:', error)
    }
}

export async function getBotInfo(bot: Telegraf<Context>): Promise<TelegramMe | null> {
    try {
        return await bot.telegram.getMe()
    } catch (error) {
        logger.error('Failed to get bot info:', error)
        return null
    }
}
