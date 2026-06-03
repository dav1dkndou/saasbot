import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { ProductHandler } from '../product.handler';
import {
    getTelegramId,
    isAdmin,
    getDocumentFromMessage,
    isSupportedTextOrCsv,
    MAX_UPLOAD_BYTES,
    parseAccountsFromFile,
    processBulkAccountUpload
} from './shared';

export async function handleBulkUploadRequest(ctx: Context, productId: string, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId || !isAdmin(telegramId, manager)) {
            ctx.reply(' Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.');
            return;
        }
        manager.pendingBulkUploads.set(telegramId, productId);

        const uploadMessage =
            ` *BULK UPLOAD AKUN*\n\n` +
            ` **CARA UPLOAD:**\n` +
            `1. Siapkan file .txt atau .csv\n` +
            `2. Format akun per baris dengan delimiter:\n` +
            ` • \`username:password\` (colon)\n` +
            ` • \`email|password\` (pipe)\n` +
            ` • \`email;password\` (semicolon)\n` +
            ` • \`email password\` (space)\n` +
            ` • \`email\tpassword\` (tab)\n\n` +
            ` **CONTOH FORMAT:**\n` +
            `\`\`\`\n` +
            `user1@gmail.com:password123\n` +
            `user2@gmail.com|password456\n` +
            `user3@gmail.com;password789\n` +
            `user4@gmail.com password000\n` +
            `\`\`\`\n\n` +
            ` *Kirim file sekarang untuk memulai upload*`;

        const keyboard = [
            [
                { text: ' Batal', callback_data: `stock_manage_${productId}` },
                { text: ' Menu Utama', callback_data: 'back_to_main' }
            ]
        ];

        ctx.reply(uploadMessage, {
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: keyboard }
        });
    } catch (error) {
        logger.error('Error in handleBulkUploadRequest:', error);
        ctx.reply(' Gagal memulai bulk upload.');
    }
}

export async function handleDocumentUpload(ctx: Context, manager: TelegramBotManager, handlers: {
    handleBulkVariantUploadFile: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
    handleVariantAccountUploadFile: (ctx: Context, uploadData: { [key: string]: unknown }, manager: TelegramBotManager) => Promise<void>;
}) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId || !isAdmin(telegramId, manager)) {
            ctx.reply(' Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.');
            return;
        }
        const bulkVariantUpload = manager.pendingBulkVariantUploads?.get(telegramId);
        if (bulkVariantUpload?.waiting) {
            await handlers.handleBulkVariantUploadFile(ctx, manager);
            return;
        }
        const bulkUploadData = manager.pendingBulkUploads.get(telegramId);
        logger.dev('[DocumentUpload] Bulk upload data found:', bulkUploadData ? 'Yes' : 'No');
        logger.dev('[DocumentUpload] Bulk upload data type:', typeof bulkUploadData);
        logger.dev('[DocumentUpload] Bulk upload data:', JSON.stringify(bulkUploadData, null, 2));

        if (!bulkUploadData) {
            ctx.reply(' Tidak ada bulk upload yang sedang berlangsung.\n\nGunakan menu Stock Management untuk memulai bulk upload.');
            return;
        }
        if (typeof bulkUploadData === 'object' && bulkUploadData.type === 'variant_accounts') {
            logger.dev('[DocumentUpload] Handling variant account upload');
            await handlers.handleVariantAccountUploadFile(ctx, bulkUploadData, manager);
            return;
        }
        const productId = typeof bulkUploadData === 'string' ? bulkUploadData : null;
        if (!productId) {
            ctx.reply(' Data upload tidak valid.');
            return;
        }

        const document = getDocumentFromMessage(ctx);
        if (!document) {
            ctx.reply(' File tidak ditemukan.');
            return;
        }
        const fileName = document.file_name || '';
        const fileSize = document.file_size || 0;

        if (fileSize > MAX_UPLOAD_BYTES) {
            ctx.reply(' File terlalu besar. Maksimal 20MB.');
            return;
        }

        if (!isSupportedTextOrCsv(fileName)) {
            ctx.reply(' Format file tidak didukung. Gunakan file .txt atau .csv');
            return;
        }
        const processingMsg = await ctx.reply('Memproses file...\n Mengunduh dan memvalidasi file');

        try {
            const fileLink = await ctx.telegram.getFileLink(document.file_id);
            const response = await fetch(fileLink.href);
            const fileContent = await response.text();
            await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, 'Memproses file...\n Memvalidasi format akun');
            const accounts = await parseAccountsFromFile(fileContent, fileName);

            if (accounts.length === 0) {
                await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, ' Tidak ada akun valid ditemukan dalam file.\n\nPastikan format: username:password atau email:password');
                return;
            }
            await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, `Memproses file...\n Ditemukan ${accounts.length} akun\n Menyimpan ke database`);
            const result = await processBulkAccountUpload(productId, accounts, manager);
            const successMessage = ` *BULK UPLOAD SELESAI*\n\n` + ` File: ${fileName}\n` + ` Total akun: ${accounts.length}\n` + ` Berhasil: ${result.success}\n` + ` Gagal: ${result.failed}\n` + `Duplikat: ${result.duplicates}\n\n` + ` Stok produk telah diperbarui`;

            await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, successMessage, { parse_mode: 'Markdown' });
            manager.pendingBulkUploads.delete(telegramId);
            setTimeout(() => ProductHandler.handleStockQuantityManagement(ctx, manager), 3000);
        } catch (error) {
            logger.error('Error processing file:', error);
            await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, ' Gagal memproses file. Pastikan format file benar.');
        }
    } catch (error) {
        logger.error('Error in handleDocumentUpload:', error);
        ctx.reply(' Gagal memproses upload file.');
    }
}
