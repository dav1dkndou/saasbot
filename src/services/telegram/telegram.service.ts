import { createServiceRoleSupabase } from '@/lib/supabase'
import type {
    TelegramMessage,
    BotInfo,
    SendMessageResult,
    TopupNotificationParams,
    TelegramChatId,
    TelegramParseMode,
    TelegramWebhookInfo,
    TelegramOperationResult,
    StoreBotJoin,
} from './types'

type TelegramApiResponse<T = unknown> = {
    ok: boolean
    result?: T
    description?: string
}

type TelegramMessageResult = {
    message_id?: number
}

type CallbackQueryAnswerPayload = {
    callback_query_id: string
    text?: string
    show_alert?: boolean
}

type EditMessagePayload = {
    chat_id: TelegramChatId
    message_id: number
    text: string
    parse_mode?: TelegramParseMode
    reply_markup?: Record<string, unknown>
}

const TELEGRAM_API_BASE = 'https://api.telegram.org'
const UNKNOWN_ERROR = 'Unknown error'
const NETWORK_ERROR = 'Network error'

export class TelegramService {
    private readonly supabase = createServiceRoleSupabase()

    async sendMessage(botToken: string, message: TelegramMessage): Promise<SendMessageResult> {
        return this.executeMessageOperation(() =>
            this.requestTelegram<TelegramMessageResult>(botToken, 'sendMessage', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(message),
            })
        )
    }

    async sendDocument(
        botToken: string,
        chatId: TelegramChatId,
        content: string,
        filename: string,
        caption?: string
    ): Promise<SendMessageResult> {
        const formData = new FormData()
        formData.append('chat_id', chatId.toString())
        formData.append('document', new Blob([content], { type: 'text/plain' }), filename)

        if (caption) {
            formData.append('caption', caption)
            formData.append('parse_mode', 'HTML')
        }

        return this.executeMessageOperation(() =>
            this.requestTelegram<TelegramMessageResult>(botToken, 'sendDocument', {
                method: 'POST',
                body: formData,
            })
        )
    }

    async getBotInfo(botToken: string): Promise<BotInfo | null> {
        const response = await this.safeRequest<TelegramApiResponse<BotInfo>>(() =>
            this.requestTelegram<BotInfo>(botToken, 'getMe')
        )

        if (!response || !response.ok || !response.result) {
            return null
        }

        return response.result
    }

    async setWebhook(botToken: string, webhookUrl: string): Promise<TelegramOperationResult> {
        return this.executeOperation(() =>
            this.requestTelegram<true>(botToken, `setWebhook?url=${encodeURIComponent(webhookUrl)}`)
        )
    }

    async getWebhookInfo(botToken: string): Promise<TelegramWebhookInfo | null> {
        const response = await this.safeRequest<TelegramApiResponse<{ url?: string; pending_update_count?: number }>>(() =>
            this.requestTelegram<{ url?: string; pending_update_count?: number }>(botToken, 'getWebhookInfo')
        )

        if (!response || !response.ok || !response.result) {
            return null
        }

        return {
            url: response.result.url || '',
            pendingUpdates: response.result.pending_update_count || 0,
        }
    }

    async deleteWebhook(botToken: string): Promise<TelegramOperationResult> {
        return this.executeOperation(() =>
            this.requestTelegram<true>(botToken, 'deleteWebhook')
        )
    }

    async notifyTopupSuccess(params: TopupNotificationParams): Promise<SendMessageResult> {
        const message = `<b>Top Up Berhasil!</b>

<b>Jumlah:</b> Rp ${params.amount.toLocaleString('id-ID')}
<b>Transaction ID:</b> ${params.transaction_id}
<b>Saldo Baru:</b> Rp ${params.new_balance.toLocaleString('id-ID')}

Terima kasih telah melakukan top up!`

        return this.sendMessage(params.bot_token, {
            chat_id: params.telegram_user_id,
            text: message,
            parse_mode: 'HTML',
        })
    }

    async getBotTokenForStore(storeId: string): Promise<string | null> {
        const { data: store, error } = await this.supabase
            .from('stores')
            .select(`
        bot_id,
        bots!inner (
          telegram_token
        )
      `)
            .eq('id', storeId)
            .single()

        if (error || !store) {
            return null
        }

        const joined = store as unknown as StoreBotJoin
        return joined.bots?.[0]?.telegram_token || null
    }

    async answerCallbackQuery(
        botToken: string,
        callbackQueryId: string,
        text?: string,
        showAlert?: boolean
    ): Promise<{ success: boolean }> {
        const payload: CallbackQueryAnswerPayload = {
            callback_query_id: callbackQueryId,
            text,
            show_alert: showAlert,
        }

        const response = await this.safeRequest<TelegramApiResponse<true>>(() =>
            this.requestTelegram<true>(botToken, 'answerCallbackQuery', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
        )

        return { success: !!response?.ok }
    }

    async editMessageText(
        botToken: string,
        chatId: TelegramChatId,
        messageId: number,
        text: string,
        parseMode?: 'HTML' | 'Markdown',
        replyMarkup?: Record<string, unknown>
    ): Promise<SendMessageResult> {
        const payload: EditMessagePayload = {
            chat_id: chatId,
            message_id: messageId,
            text,
            parse_mode: parseMode,
            reply_markup: replyMarkup,
        }

        return this.executeMessageOperation(() =>
            this.requestTelegram<TelegramMessageResult>(botToken, 'editMessageText', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
        )
    }

    private async requestTelegram<T>(
        botToken: string,
        endpoint: string,
        init?: RequestInit
    ): Promise<TelegramApiResponse<T>> {
        const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${endpoint}`, init)
        return (await response.json()) as TelegramApiResponse<T>
    }

    private async executeMessageOperation(
        operation: () => Promise<TelegramApiResponse<TelegramMessageResult>>
    ): Promise<SendMessageResult> {
        try {
            const data = await operation()

            if (!data.ok) {
                return {
                    success: false,
                    error: data.description || UNKNOWN_ERROR,
                }
            }

            return {
                success: true,
                message_id: data.result?.message_id,
            }
        } catch (err) {
            return {
                success: false,
                error: err instanceof Error ? err.message : NETWORK_ERROR,
            }
        }
    }

    private async executeOperation(
        operation: () => Promise<TelegramApiResponse<unknown>>
    ): Promise<TelegramOperationResult> {
        try {
            const data = await operation()

            if (data.ok) {
                return { success: true }
            }

            return { success: false, error: data.description || UNKNOWN_ERROR }
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : NETWORK_ERROR }
        }
    }

    private async safeRequest<T>(request: () => Promise<T>): Promise<T | null> {
        try {
            return await request()
        } catch {
            return null
        }
    }
}

export const telegramService = new TelegramService()
