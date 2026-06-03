import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { requireAdminAccess } from './shared'

const BROADCAST_ERROR_MESSAGE = ' Gagal memuat broadcast management.'

const BROADCAST_MESSAGE =
    ` *BROADCAST MANAGEMENT*\n\n` +
    `Kirim pesan yang ingin di-broadcast ke semua customer:\n\n` +
    ` Tips:\n` +
    `• Gunakan pesan yang jelas dan menarik\n` +
    `• Hindari spam berlebihan\n` +
    `• Pesan akan dikirim ke semua customer aktif\n\n` +
    `Ketik pesan Anda sekarang:`

const BROADCAST_KEYBOARD = [
    [' Batal Broadcast', ' Kembali ke Menu Utama']
]

const BROADCAST_INLINE_KEYBOARD = {
    inline_keyboard: [[
        { text: ' Batal', callback_data: 'admin_back_main' }
    ]]
}

async function resolveAdminTelegramId(
    ctx: Context,
    manager: TelegramBotManager,
    mode?: 'edit'
): Promise<number | null> {
    const telegramId = await requireAdminAccess(ctx, manager, mode)
    return telegramId || null
}

function markWaitingForBroadcast(manager: TelegramBotManager, telegramId: number): void {
    manager.waitingForBroadcast.add(telegramId)
}

async function handleAdminBroadcast(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await resolveAdminTelegramId(ctx, manager)
        if (!telegramId) {
            return
        }

        markWaitingForBroadcast(manager, telegramId)

        ctx.reply(BROADCAST_MESSAGE, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: BROADCAST_KEYBOARD,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminBroadcast:', error)
        ctx.reply(BROADCAST_ERROR_MESSAGE)
    }
}

async function handleAdminBroadcastEdit(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await resolveAdminTelegramId(ctx, manager, 'edit')
        if (!telegramId) {
            return
        }

        markWaitingForBroadcast(manager, telegramId)

        await ctx.editMessageText(BROADCAST_MESSAGE, {
            parse_mode: 'Markdown',
            reply_markup: BROADCAST_INLINE_KEYBOARD
        })
    } catch (error) {
        logger.error('Error in handleAdminBroadcastEdit:', error)
        try {
            await ctx.editMessageText(BROADCAST_ERROR_MESSAGE)
        } catch (_e) {
            ctx.reply(BROADCAST_ERROR_MESSAGE)
        }
    }
}

export {
    handleAdminBroadcast,
    handleAdminBroadcastEdit
}
