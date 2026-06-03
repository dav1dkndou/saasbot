import { logger } from '@/lib/logger'
import { SupabaseClient } from '@supabase/supabase-js'
import { Context } from 'telegraf'
import { AdminHandler } from '../handlers/admin.handler'
import { CallbackHandler } from '../handlers/callback.handler'
import { FileHandler } from '../handlers/file.handler'
import { MessagingHandler } from '../handlers/messaging.handler'
import { OrderHandler } from '../handlers/order.handler'
import { ProductHandler } from '../handlers/product.handler'
import { UserHandler } from '../handlers/user.handler'
import type { TelegramBotManager } from '../index'

type CommandRunner = (ctx: Context) => Promise<void> | void

async function trackIncoming(ctx: Context, manager: TelegramBotManager, metadata: Record<string, unknown>) {
    await UserHandler.saveCustomerData(ctx, manager)
    await UserHandler.trackUsage(ctx, 'message_received', metadata, manager)
}

function isExpiredCallbackError(message: string): boolean {
    return message.includes('query is too old') || message.includes('query ID is invalid')
}

function isTimeoutOperationError(message: string): boolean {
    return message.includes('Promise timed out') || message.includes('TimeoutError')
}

function registerCommand(
    manager: TelegramBotManager,
    command: string,
    action: CommandRunner
): void {
    manager.bot.command(command, async (ctx) => {
        await trackIncoming(ctx, manager, { command })
        await action(ctx)
    })
}

function getCallbackData(ctx: Context): string | undefined {
    const query = ctx.callbackQuery
    if (!query || !('data' in query)) return undefined
    return typeof query.data === 'string' ? query.data : undefined
}

async function handlePhotoUpload(ctx: Context, manager: TelegramBotManager) {
    const telegramId = ctx.from?.id
    if (!telegramId || !manager.waitingForBroadcast.has(telegramId)) return

    try {
        const message = ctx.message as { photo?: Array<{ file_id: string }>; caption?: string } | undefined
        const photos = message?.photo
        if (!photos || photos.length === 0) {
            ctx.reply(' Gagal mendapatkan foto. Silakan coba lagi.')
            return
        }

        const photo = photos[photos.length - 1]
        const fileId = photo.file_id
        const caption = message?.caption || 'Broadcast Image'

        logger.dev('[Bot] Photo received for broadcast:', { fileId, caption })
        await MessagingHandler.handleBroadcastMessage(ctx, caption, manager, fileId)
    } catch (error) {
        logger.error('Error handling photo for broadcast:', error)
        ctx.reply(' Gagal memproses foto. Silakan coba lagi.')
    }
}

function setupBlockedCustomerMiddleware(manager: TelegramBotManager, db: SupabaseClient) {
    manager.bot.use(async (ctx, next) => {
        const userId = ctx.from?.id
        if (!userId) return next()

        try {
            const currentBotId = await manager.getBotId()
            if (!currentBotId) {
                logger.warn('[Bot] Bot ID not initialized, skipping block check')
                return next()
            }

            const { data: customer, error: customerError } = await db
                .from('customers')
                .select('status, block_reason')
                .eq('telegram_id', userId)
                .eq('bot_id', currentBotId)
                .single()

            logger.dev(`[Bot] Checking user ${userId} with bot ${currentBotId}:`, { customer, error: customerError })

            if (customer?.status === 'blocked') {
                const blockReason = customer.block_reason || 'Tidak ada alasan yang diberikan'

                await ctx.reply(
                    `
 *Akun Anda Telah Diblokir*

 *Alasan:* ${blockReason}

 *Hubungi owner bot untuk informasi lebih lanjut.*

Anda tidak dapat menggunakan bot ini sampai status diblokir dicabut.
          `,
                    { parse_mode: 'Markdown' }
                )

                logger.dev(`[Bot] Blocked user ${userId} attempted to use bot. Reason: ${blockReason}`)
                return
            }
        } catch (error) {
            logger.error(' [Bot] Error checking customer status:', error)
        }

        return next()
    })
}

function setupCommandHandlers(manager: TelegramBotManager) {
    const showMainMenu: CommandRunner = async (ctx) => {
        await MessagingHandler.showMainMenu(ctx, manager)
    }

    manager.bot.start(async ctx => {
        await trackIncoming(ctx, manager, { command: 'start' })
        await showMainMenu(ctx)
    })

    manager.bot.help(async ctx => {
        await trackIncoming(ctx, manager, { command: 'help' })
        await showMainMenu(ctx)
    })

    registerCommand(manager, 'menu', showMainMenu)
    registerCommand(manager, 'status', async (ctx) => {
        await ctx.reply(' Bot aktif dan berjalan dengan baik!')
    })
    registerCommand(manager, 'admin', (ctx) => AdminHandler.handleAdminCommand(ctx, manager))
    registerCommand(manager, 'admincode', (ctx) => AdminHandler.handleAdminCodeCommand(ctx, manager))
    registerCommand(manager, 'products', (ctx) => ProductHandler.handleProductCatalog(ctx, manager))
    registerCommand(manager, 'order', (ctx) => OrderHandler.handleStartOrder(ctx, manager))
    registerCommand(manager, 'myorders', (ctx) => OrderHandler.handleMyOrders(ctx, manager))
    registerCommand(manager, 'profile', (ctx) => UserHandler.handleProfile(ctx))
    registerCommand(manager, 'saldo', (ctx) => UserHandler.handleSaldoMenu(ctx, manager))
    registerCommand(manager, 'stok', (ctx) => MessagingHandler.handleStokCommand(ctx, manager))
    registerCommand(manager, 'stock', (ctx) => MessagingHandler.handleStokCommand(ctx, manager))
}

function setupEventHandlers(manager: TelegramBotManager) {
    manager.bot.on('callback_query', async ctx => {
        const callbackData = getCallbackData(ctx)
        await trackIncoming(ctx, manager, { type: 'callback_query', data: callbackData })
        await CallbackHandler.handleCallbackQuery(ctx, manager)
    })

    manager.bot.on('text', async ctx => {
        await trackIncoming(ctx, manager, { type: 'text_message', text: ctx.message?.text })
        await MessagingHandler.handleTextMessage(ctx, manager)
    })

    manager.bot.on('document', async ctx => {
        await trackIncoming(ctx, manager, { type: 'document_upload', file_name: ctx.message?.document?.file_name })
        await FileHandler.handleDocumentUpload(ctx, manager)
    })

    manager.bot.on('photo', async ctx => {
        await trackIncoming(ctx, manager, { type: 'photo_upload' })
        await handlePhotoUpload(ctx, manager)
    })
}

function setupErrorHandler(manager: TelegramBotManager) {
    manager.bot.catch((err, ctx) => {
        const errorMessage = err instanceof Error ? err.message : String(err)

        if (isExpiredCallbackError(errorMessage)) {
            logger.dev(' [Bot] Callback query expired (user clicked old button), ignoring')
            return
        }

        if (isTimeoutOperationError(errorMessage)) {
            logger.dev(' [Bot] Operation timed out, this may be expected during broadcast')
            return
        }

        logger.error('Bot error:', err)

        try {
            ctx.reply(' Terjadi kesalahan. Silakan coba lagi.')
        } catch (_replyError) {
            logger.dev(' [Bot] Could not send error message to user')
        }
    })
}

export function setupDefaultHandlers(manager: TelegramBotManager, db: SupabaseClient) {
    setupBlockedCustomerMiddleware(manager, db)
    setupCommandHandlers(manager)
    setupEventHandlers(manager)
    setupErrorHandler(manager)
}
