import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager, supabaseServiceRole } from '../..';

export async function showMainMenu(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = ctx.from?.id;
        let saldo = 0;
        let isAdmin = false;
        let customerInfo = null;
        let storeBanner = null;

        if (telegramId) {
            const botId = await manager.getBotId();
            if (!botId) {
                logger.error(' [Bot] Cannot show menu: bot_id not found');
                ctx.reply(' Terjadi kesalahan sistem.');
                return;
            }

            const { data: customer, error } = await supabaseServiceRole
                .from('customers')
                .select('id, telegram_id, bot_id, first_name, last_name, username, email, phone, balance, is_admin')
                .eq('telegram_id', telegramId)
                .eq('bot_id', botId)
                .single();

            if (error) {
                logger.error(' [Bot] Error fetching customer:', error);
            }

            customerInfo = customer;
            saldo = customer?.balance || 0;
            isAdmin = customer?.is_admin || false;

            const { data: store, error: storeError } = await supabaseServiceRole.from('stores').select('banner_url, show_banner, status').eq('bot_id', botId).maybeSingle();

            logger.dev('[Bot] Store query result:', { store, storeError, botId });

            if (store && store.banner_url && store.show_banner !== false) {
                storeBanner = store.banner_url;
                logger.dev(' [Bot] Store banner found:', storeBanner);
            } else {
                logger.dev(' [Bot] No banner to show:', {
                    hasStore: !!store,
                    showBanner: store?.show_banner,
                    hasBannerUrl: !!store?.banner_url
                });
            }

            logger.dev('[Bot] Customer info:', {
                telegram_id: telegramId,
                bot_id: botId,
                email: customer?.email,
                is_admin: isAdmin,
                first_name: customer?.first_name
            });

            if (isAdmin) {
                manager.adminUsers.add(telegramId);
            }
        }

        const now = new Date().toLocaleString('id-ID', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });

        const username = ctx.from?.username ? `@${ctx.from.username}` : customerInfo?.first_name || 'User';

        const welcomeMessage = `Halo ${username}\n` + `<blockquote>${now}</blockquote>\n\n` + `<b>INFORMASI USER</b>\n\n` + `・ID: ${telegramId}\n` + `・Username: ${username}\n` + `・Saldo: Rp. ${saldo.toLocaleString('id-ID')}\n` + `・Role: ${isAdmin ? 'admin' : 'member'}\n\n` + `${isAdmin ? 'Status: Verified User (admin)' : 'Status: Verified User'}\n\n` + `<blockquote>SHORTCUTS</blockquote>\n\n` + `/start – Mulai bot\n` + `/stok – Cek stok produk\n` + `/saldo – Cek saldo`;

        const keyboardMarkup = await manager.getStandardKeyboard(ctx);

        if (storeBanner) {
            try {
                await ctx.replyWithPhoto(storeBanner, {
                    caption: welcomeMessage,
                    parse_mode: 'HTML',
                    reply_markup: keyboardMarkup
                });
                logger.dev('[Bot] Welcome message sent with banner');
            } catch (bannerError) {
                logger.error(' [Bot] Failed to send banner, sending text only:', bannerError);
                ctx.reply(welcomeMessage, {
                    parse_mode: 'HTML',
                    reply_markup: keyboardMarkup
                });
            }
        } else {
            ctx.reply(welcomeMessage, {
                parse_mode: 'HTML',
                reply_markup: keyboardMarkup
            });
        }
    } catch (error) {
        logger.error('Error in showMainMenu:', error);
        ctx.reply(' Gagal memuat menu utama.');
    }
}

export async function handleCaraOrder(ctx: Context) {
    const message =
        `*CARA ORDER*\n\n` +
        ` PANDUAN ORDER \n` +
        `1. Pilih "List Produk" \n` +
        `2. Pilih kategori yang diinginkan \n` +
        `3. Pilih nomor produk (contoh: 1) \n` +
        `4. Pilih varian produk \n` +
        `5. Atur jumlah pembelian \n` +
        `6. Pilih metode pembayaran: \n` +
        ` • QRIS (Scan QR Code) \n` +
        ` • Saldo (Jika tersedia) \n` +
        `7. Lakukan pembayaran \n` +
        `8. Akun akan dikirim otomatis \n\n` +
        `*Tips:*\n` +
        `• Pastikan saldo cukup untuk pembayaran saldo\n` +
        `• Simpan akun yang diterima dengan baik\n` +
        `• Hubungi admin jika ada kendala`;

    ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: {
            keyboard: [['List Produk'], ['Kembali ke Menu']],
            resize_keyboard: true
        }
    });
}

export async function handleContactAdmin(ctx: Context) {
    try {
        const adminTelegram = process.env.ADMIN_TELEGRAM_USERNAME || '@admin';
        const adminEmail = process.env.ADMIN_CONTACT_EMAIL || process.env.SMTP_FROM_EMAIL || 'support@runcubesapps.id';
        const message = ` *HUBUNGI ADMIN*\n\n` + ` Untuk top up saldo atau bantuan lainnya:\n\n` + ` Telegram: ${adminTelegram}\n` + ` Email: ${adminEmail}\n` + ` Jam Kerja: 09:00 - 17:00 WIB\n\n` + ` *Cara Top Up Saldo:*\n` + `1. Hubungi admin via Telegram\n` + `2. Sebutkan nominal yang ingin di-top up\n` + `3. Transfer sesuai instruksi admin\n` + `4. Kirim bukti transfer\n` + `5. Saldo akan ditambahkan dalam 5-10 menit\n\n` + ` Transaksi aman dan terpercaya`;

        const keyboard = [[' Cek Saldo', ' Kembali ke Menu']];

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        });
    } catch (error) {
        logger.error('Error in handleContactAdmin:', error);
        ctx.reply(' Gagal memuat informasi kontak admin.');
    }
}
