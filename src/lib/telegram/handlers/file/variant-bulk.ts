import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { CallbackHandler } from '../callback.handler';
import { getInternalApiUrl } from '@/lib/url-utils';
import {
    getTelegramId,
    getDocumentFromMessage,
    isSupportedTextOrCsv,
    MAX_VARIANTS_PER_UPLOAD,
    parseVariantsFromFileWithDetails
} from './shared';

export async function handleBulkVariantUploadFile(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        const document = getDocumentFromMessage(ctx);
        if (!document) {
            ctx.reply(' File tidak ditemukan.');
            return;
        }
        const fileName = document.file_name || '';
        if (!isSupportedTextOrCsv(fileName)) {
            ctx.reply(' Format file tidak didukung. Gunakan file CSV atau TXT.');
            return;
        }

        ctx.reply(' Memproses file varian...');
        const fileLink = await ctx.telegram.getFileLink(document.file_id);
        const response = await fetch(fileLink.href);
        const fileContent = await response.text();
        const parseResult = parseVariantsFromFileWithDetails(fileContent);
        const variants = parseResult.variants;

        if (variants.length === 0) {
            let errorMessage = ' TIDAK ADA VARIAN VALID DITEMUKAN\n\n';
            errorMessage += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
            errorMessage += `┊ ANALISIS FILE \n`;
            errorMessage += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
            errorMessage += `┊ File: ${fileName}\n`;
            errorMessage += `┊ Total baris: ${parseResult.totalLines}\n`;
            errorMessage += `┊ Baris kosong: ${parseResult.emptyLines}\n`;
            errorMessage += `┊ Header terdeteksi: ${parseResult.headerLines}\n`;
            errorMessage += `┊ Error parsing: ${parseResult.errorCount}\n`;
            errorMessage += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;

            if (parseResult.errors.length > 0) {
                errorMessage += ` Error Details (3 pertama):\n`;
                parseResult.errors.slice(0, 3).forEach((error, index) => {
                    errorMessage += `${index + 1}. ${error}\n`;
                });
                if (parseResult.errors.length > 3) {
                    errorMessage += `... dan ${parseResult.errors.length - 3} error lainnya\n`;
                }
                errorMessage += `\n`;
            }

            errorMessage += ` Format yang benar:\n`;
            errorMessage += `product_id,variant_name,description,price,stock_quantity\n\n`;
            errorMessage += ` Contoh:\n`;
            errorMessage += `abc123,Basic Plan,Premium,45000,20\n`;
            errorMessage += `abc123,Pro Plan,Family,65000,15\n\n`;
            errorMessage += ` Tips:\n`;
            errorMessage += `• Gunakan product_id yang valid (UUID)\n`;
            errorMessage += `• Nama varian tidak boleh kosong\n`;
            errorMessage += `• Harga harus angka positif\n`;
            errorMessage += `• Stok harus angka non-negatif`;

            ctx.reply(errorMessage);
            return;
        }

        if (variants.length > MAX_VARIANTS_PER_UPLOAD) {
            ctx.reply(' Maksimal 100 varian per upload. File Anda memiliki ' + variants.length + ' varian.');
            return;
        }
        let previewMessage = ` PREVIEW VARIAN YANG AKAN DIUPLOAD\n\n`;
        previewMessage += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        previewMessage += `┊ RINGKASAN \n`;
        previewMessage += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        previewMessage += `┊ Total varian: ${variants.length}\n`;
        previewMessage += `┊ File: ${fileName}\n`;
        previewMessage += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;
        previewMessage += ` Preview (5 pertama):\n\n`;
        variants.slice(0, 5).forEach((variant, index) => {
            previewMessage += `${index + 1}. ${variant.name}\n`;
            previewMessage += ` Rp ${variant.price.toLocaleString('id-ID')}\n`;
            previewMessage += ` Stok: ${variant.stock_quantity}\n`;
            previewMessage += ` Produk: ${variant.product_id.substring(0, 8)}...\n\n`;
        });

        if (variants.length > 5) {
            previewMessage += `... dan ${variants.length - 5} varian lainnya\n\n`;
        }

        previewMessage += ` Lanjutkan upload varian?`;
        manager.pendingBulkVariantUploads.set(telegramId, {
            waiting: false,
            variants: variants,
            fileName: fileName
        });

        const keyboard = [[' Ya, Upload Semua', ' Batal Upload'], [' Kembali ke Kelola Varian']];

        ctx.reply(previewMessage, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleBulkVariantUploadFile:', error);
        ctx.reply(' Gagal memproses file varian.');
    }
}

export async function handleConfirmBulkVariantUpload(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        const bulkData = manager.pendingBulkVariantUploads?.get(telegramId);
        if (!bulkData?.variants) {
            ctx.reply(' Data varian tidak ditemukan.');
            return;
        }

        const variants = bulkData.variants;
        ctx.reply(` Mengupload ${variants.length} varian...`);

        let successCount = 0;
        let errorCount = 0;
        const errors: string[] = [];
        for (const variant of variants) {
            try {
                const response = await fetch(getInternalApiUrl(`/api/products/${variant.product_id}/variants`), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: variant.name,
                        description: variant.description,
                        price: variant.price,
                        stock_quantity: variant.stock_quantity,
                        is_active: true,
                        sort_order: 1,
                        bot_access: true
                    })
                });

                const result = await response.json();

                if (result.success) {
                    successCount++;
                } else {
                    errorCount++;
                    errors.push(`${variant.name}: ${result.error}`);
                }
            } catch (_error) {
                errorCount++;
                errors.push(`${variant.name}: Network error`);
            }
        }
        let resultMessage = ` *HASIL BULK UPLOAD VARIAN*\n\n`;
        resultMessage += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        resultMessage += `┊ STATISTIK \n`;
        resultMessage += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        resultMessage += `┊ Total diproses: ${variants.length}\n`;
        resultMessage += `┊ Berhasil: ${successCount}\n`;
        resultMessage += `┊ Gagal: ${errorCount}\n`;
        resultMessage += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;

        if (errorCount > 0 && errors.length > 0) {
            resultMessage += `*Error Details (5 pertama):*\n`;
            errors.slice(0, 5).forEach((error, index) => {
                resultMessage += `${index + 1}. ${error}\n`;
            });
            if (errors.length > 5) {
                resultMessage += `... dan ${errors.length - 5} error lainnya\n`;
            }
        }

        ctx.reply(resultMessage, { parse_mode: 'Markdown' });
        manager.pendingBulkVariantUploads.delete(telegramId);
        setTimeout(() => CallbackHandler.handleVariantManagement(ctx, manager), 3000);
    } catch (error) {
        logger.error('Error in handleConfirmBulkVariantUpload:', error);
        ctx.reply(' Gagal mengupload varian.');
    }
}

export async function handleCancelBulkVariantUpload(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;
        manager.pendingBulkVariantUploads?.delete(telegramId);

        ctx.reply(' Upload varian dibatalkan.');
        setTimeout(() => CallbackHandler.handleVariantManagement(ctx, manager), 1000);
    } catch (error) {
        logger.error('Error in handleCancelBulkVariantUpload:', error);
        ctx.reply(' Gagal membatalkan upload.');
    }
}
