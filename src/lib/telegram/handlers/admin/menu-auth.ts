import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { MessagingHandler } from '../messaging.handler'

async function showAdminMenu(ctx: Context, manager: TelegramBotManager) {
    try {
        const message = `*ADMIN PANEL*\n\n` +
            `Selamat datang di panel admin!\n` +
            `Pilih fitur admin yang ingin Anda gunakan:`
        const inlineKeyboard = [
            [
                { text: 'Order Management', callback_data: 'admin_orders' },
                { text: 'Product Management', callback_data: 'admin_stock' }
            ],
            [
                { text: 'Customer Management', callback_data: 'admin_customers' },
                { text: 'Transaction Management', callback_data: 'admin_transactions' }
            ],
            [
                { text: 'Analytics Dashboard', callback_data: 'admin_analytics' },
                { text: 'Broadcast Management', callback_data: 'admin_broadcast' }
            ]
        ]

        const _standardKeyboard = await manager.getStandardKeyboard(ctx)

        await ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: inlineKeyboard
            }
        })
    } catch (error) {
        logger.error('Error in showAdminMenu:', error)
        ctx.reply(' Gagal memuat menu admin.')
    }
}

async function showAdminMenuEdit(ctx: Context) {
    try {
        const message = `ADMIN PANEL\n\n` +
            `Selamat datang di panel admin!\n` +
            `Pilih fitur admin yang ingin Anda gunakan:`
        const inlineKeyboard = [
            [
                { text: 'Order Management', callback_data: 'admin_orders' },
                { text: 'Stock Management', callback_data: 'admin_stock' }
            ],
            [
                { text: 'Customer Management', callback_data: 'admin_customers' },
                { text: 'Transaction Management', callback_data: 'admin_transactions' }
            ],
            [
                { text: 'Analytics Dashboard', callback_data: 'admin_analytics' },
                { text: 'Broadcast Management', callback_data: 'admin_broadcast' }
            ]
        ]

        await ctx.editMessageText(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: inlineKeyboard
            }
        })
    } catch (error) {
        logger.error('Error in showAdminMenuEdit:', error)
        try {
            await ctx.editMessageText(' Gagal memuat menu admin.')
        } catch (_e) {
            ctx.reply(' Gagal memuat menu admin.')
        }
    }
}

async function handleAdminCommand(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = ctx.from?.id
        if (!telegramId) return

        if (manager.adminUsers.has(telegramId)) {
            await showAdminMenu(ctx, manager)
        } else {
            const message = `ADMIN ACCESS\n\n` +
                `Masukkan kode admin untuk mengakses fitur admin.\n\n` +
                `Ketik: /admincode [kode_admin]`

            ctx.reply(message, { parse_mode: 'Markdown' })
        }
    } catch (error) {
        logger.error('Error in handleAdminCommand:', error)
        ctx.reply(' Terjadi kesalahan.')
    }
}

async function handleAdminCodeCommand(ctx: Context, manager: TelegramBotManager) {
    try {
        logger.dev('[AdminCode] Handler called');
        const telegramId = ctx.from?.id
        if (!telegramId) {
            logger.dev('[AdminCode] No telegram ID found');
            return
        }

        const text = ctx.message && 'text' in ctx.message ? ctx.message.text : ''
        const parts = text.split(' ')
        logger.dev('[AdminCode] Text received:', text, 'Parts:', parts);

        if (parts.length < 2) {
            const helpMessage = `ADMIN ACTIVATION\n\n` +
                `Format: \`/admincode [kode_aktivasi]\`\n\n` +
                `Contoh:\n` +
                `\`/admincode ADMIN_1a2b3c4d_ABCDEF\`\n\n` +
                ` Dapatkan kode aktivasi dari dashboard web Anda.`

            ctx.reply(helpMessage, { parse_mode: 'Markdown' })
            return
        }

        const adminCode = parts[1]
        logger.dev('[AdminCode] Processing code:', adminCode, 'for telegram_id:', telegramId);
        const processingMsg = await ctx.reply('Memvalidasi kode aktivasi...')
        const telegramUsername = ctx.from?.username || null
        if (!telegramUsername) {
            await ctx.reply(
                'PERINGATAN\n\n' +
                'Akun Telegram Anda belum memiliki username.\n\n' +
                'Untuk menggunakan fitur "Hubungi Pemilik" di storefront, ' +
                'silakan buat username terlebih dahulu di:\n' +
                'Settings -> Username\n\n' +
                'Aktivasi akan tetap dilanjutkan, tetapi customer tidak dapat menghubungi Anda via tombol "Hubungi Pemilik".',
                { parse_mode: 'Markdown' }
            )
        }

        const validationResult = await MessagingHandler.validateActivationCode(adminCode, telegramId, telegramUsername, manager)

        if (validationResult.success) {
            manager.adminUsers.add(telegramId)

            const successMessage = `ADMIN ACCESS GRANTED\n\n` +
                `Selamat datang, ${validationResult.admin_name}!\n\n` +
                `Fitur admin telah diaktifkan untuk akun Anda.\n` +
                `Menu admin akan muncul di keyboard utama.\n\n` +
                `Ketik /admin atau klik tombol "Admin Panel" untuk mengakses fitur admin.`

            await ctx.telegram.editMessageText(
                ctx.chat?.id,
                processingMsg.message_id,
                undefined,
                successMessage,
                { parse_mode: 'Markdown' }
            )
            setTimeout(() => MessagingHandler.showMainMenu(ctx, manager), 2000)
        } else {
            const errorMessage = ` *AKTIVASI GAGAL*\n\n` +
                `${validationResult.error}\n\n` +
                ` Pastikan:\n` +
                `• Kode aktivasi benar dan belum expired\n` +
                `• Kode dibuat untuk Telegram ID Anda\n` +
                `• Kode belum pernah digunakan`

            await ctx.telegram.editMessageText(
                ctx.chat?.id,
                processingMsg.message_id,
                undefined,
                errorMessage,
                { parse_mode: 'Markdown' }
            )
        }
    } catch (error) {
        logger.error('Error in handleAdminCodeCommand:', error)
        ctx.reply(' Terjadi kesalahan saat memvalidasi kode aktivasi.')
    }
}

export {
    handleAdminCodeCommand,
    handleAdminCommand,
    showAdminMenu,
    showAdminMenuEdit
}
