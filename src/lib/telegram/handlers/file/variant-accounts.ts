import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { ProductHandler } from '../product.handler';
import { CallbackHandler } from '../callback.handler';
import { getInternalApiUrl } from '@/lib/url-utils';
import type { DbProduct, DbVariant, VariantMap } from '../../types';
import {
    getTelegramId,
    getDocumentFromMessage,
    isSupportedTextOrCsv,
    MAX_ACCOUNTS_PER_FILE,
    MAX_ACCOUNTS_MANUAL_INPUT,
    parseAccountsFromFile,
    VariantUploadData
} from './shared';

export async function handleVariantAccountUpload(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        const variantAction = manager.pendingVariantActions?.get(telegramId);
        if (!variantAction?.product) {
            ctx.reply(' Produk tidak ditemukan. Silakan pilih produk lagi.');
            await ProductHandler.handleStockQuantityManagement(ctx, manager);
            return;
        }

        const product = variantAction.product;
        const response = await fetch(getInternalApiUrl(`/api/products/${product.id}/variants?bot_access=true`));
        const variantsData = await response.json();

        if (!variantsData.success || !variantsData.variants?.length) {
            ctx.reply(' Produk ini belum memiliki varian. Silakan buat varian terlebih dahulu.');
            return;
        }

        const variants = variantsData.variants.filter((v: DbVariant) => v.is_active);

        if (variants.length === 0) {
            ctx.reply(' Tidak ada varian aktif. Silakan aktifkan varian terlebih dahulu.');
            return;
        }

        let message = ` UPLOAD AKUN VARIAN\n\n`;
        message += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        message += `┊ ${product.name} \n`;
        message += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        message += `┊ Pilih varian untuk upload akun: \n`;
        message += `┊ Total varian: ${variants.length}\n`;
        message += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;
        variants.forEach((variant: DbVariant, index: number) => {
            message += `${index + 1}. ${variant.name}\n`;
            message += ` Rp ${variant.price.toLocaleString('id-ID')}\n`;
            message += ` Stok: ${variant.stock_quantity}\n\n`;
        });

        message += ` Ketik nomor varian untuk upload akun`;
        const variantMap: VariantMap = {};
        variants.forEach((variant: DbVariant, index: number) => {
            variantMap[String(index + 1)] = variant;
        });
        manager.pendingVariantActions.set(telegramId, {
            action: 'select_variant_for_accounts',
            product: product,
            variants: variantMap
        });

        const keyboard = [[' Batal Upload', ' Kembali ke Produk']];

        ctx.reply(message, {
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantAccountUpload:', error);
        ctx.reply(' Gagal memuat daftar varian.');
    }
}

export async function handleVariantAccountUploadFile(ctx: Context, uploadData: VariantUploadData, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        const document = getDocumentFromMessage(ctx);
        if (!document) {
            ctx.reply(' File tidak ditemukan.');
            return;
        }

        const fileName = document.file_name || 'unknown.txt';
        const variant = uploadData.variant;
        const product = uploadData.product;

        if (!variant || !product) {
            ctx.reply(' Data varian/produk tidak ditemukan. Silakan ulangi proses upload.');
            return;
        }
        if (!isSupportedTextOrCsv(fileName)) {
            ctx.reply(' Format file tidak didukung. Gunakan file .txt atau .csv');
            return;
        }

        ctx.reply(' Memproses file akun varian...');
        const fileLink = await ctx.telegram.getFileLink(document.file_id);
        const response = await fetch(fileLink.href);
        const fileContent = await response.text();
        const accounts = await parseAccountsFromFile(fileContent, fileName);

        if (accounts.length === 0) {
            ctx.reply(' Tidak ada akun valid ditemukan dalam file.\n\nPastikan format: email|password atau email:password');
            return;
        }

        if (accounts.length > MAX_ACCOUNTS_PER_FILE) {
            ctx.reply(` Terlalu banyak akun. Maksimal 1000 akun per upload. File Anda memiliki ${accounts.length} akun.`);
            return;
        }
        let previewMessage = ` PREVIEW AKUN VARIAN\n\n`;
        previewMessage += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        previewMessage += `┊ RINGKASAN \n`;
        previewMessage += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        previewMessage += `┊ Produk: ${product.name}\n`;
        previewMessage += `┊ Varian: ${variant.name}\n`;
        previewMessage += `┊ Total akun: ${accounts.length}\n`;
        previewMessage += `┊ File: ${fileName}\n`;
        previewMessage += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;
        previewMessage += ` Preview (3 pertama):\n\n`;
        accounts.slice(0, 3).forEach((account, index) => {
            const email = account.email || 'N/A';
            const password = account.password ? '***' + account.password.slice(-3) : 'N/A';
            previewMessage += `${index + 1}. ${email} | ${password}\n`;
        });

        if (accounts.length > 3) {
            previewMessage += `... dan ${accounts.length - 3} akun lainnya\n\n`;
        }

        previewMessage += ` Upload ${accounts.length} akun ke varian ini?`;
        const confirmData = {
            type: 'variant_accounts_confirm',
            variant: {
                id: variant.id,
                name: variant.name,
                price: variant.price,
                stock_quantity: variant.stock_quantity
            } as DbVariant,
            product: {
                id: product.id,
                name: product.name
            },
            accounts: accounts,
            fileName: fileName,
            timestamp: Date.now()
        };

        manager.pendingBulkUploads.set(telegramId, confirmData);
        logger.dev('[Bot] Stored confirmation data for user:', telegramId);
        logger.dev('[Bot] Confirmation data type:', confirmData.type);
        logger.dev('[Bot] Stored variant ID:', confirmData.variant.id);
        logger.dev('[Bot] Stored product ID:', confirmData.product.id);
        logger.dev('[Bot] Stored accounts count:', confirmData.accounts.length);
        logger.dev('[Bot] pendingBulkUploads size after set:', manager.pendingBulkUploads.size);
        const verifyData = manager.pendingBulkUploads.get(telegramId);
        logger.dev('[Bot] Verification - data exists:', verifyData ? 'Yes' : 'No');
        logger.dev('[Bot] Verification - data type:', typeof verifyData === 'object' ? verifyData?.type : 'string');

        const keyboard = [[' Ya, Upload Semua', ' Batal Upload'], [' Pilih Varian Lain']];

        ctx.reply(previewMessage, {
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantAccountUploadFile:', error);
        ctx.reply(' Gagal memproses file akun varian.');
    }
}

export async function handleConfirmVariantAccountUpload(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        logger.dev('[Bot] Confirming variant account upload for user:', telegramId);
        logger.dev('[Bot] Current pendingBulkUploads size:', manager.pendingBulkUploads?.size || 0);
        logger.dev('[Bot] All pending upload keys:', Array.from(manager.pendingBulkUploads?.keys() || []));

        const uploadData = manager.pendingBulkUploads.get(telegramId);
        logger.dev('[Bot] Upload data found:', uploadData ? 'Yes' : 'No');
        logger.dev('[Bot] Upload data type:', typeof uploadData === 'object' ? uploadData?.type : 'string');
        logger.dev('[Bot] Full upload data:', JSON.stringify(uploadData, null, 2));
        const variantAction = manager.pendingVariantActions?.get(telegramId);
        logger.dev('[Bot] Variant action found:', variantAction ? 'Yes' : 'No');
        logger.dev('[Bot] Variant action data:', JSON.stringify(variantAction, null, 2));
        if (!uploadData || typeof uploadData === 'string' || (uploadData.type !== 'variant_accounts_confirm' && uploadData.type !== 'variant_accounts')) {
            logger.dev('[Bot] Invalid upload data or wrong type');
            logger.dev('[Bot] Attempting emergency state recovery...');
            if (variantAction && variantAction.action === 'select_variant_for_accounts_from_list') {
                logger.dev('[Bot] Found variant action data as fallback:', variantAction);
                ctx.reply(' Upload session expired. Please select the variant again and re-upload your file.');
                await CallbackHandler.handleShowAllVariants(ctx, manager);
                return;
            }

            ctx.reply(' Data upload tidak ditemukan. Silakan mulai ulang dari menu Stock Management.');
            return;
        }

        const { variant, product, accounts } = uploadData;
        if (!variant || !product || !accounts) {
            logger.dev('[Bot] Missing required data:', { variant: !!variant, product: !!product, accounts: !!accounts });
            ctx.reply(' Data tidak lengkap. Silakan ulangi proses upload.');
            return;
        }

        logger.dev('[Bot] All data validated, proceeding with upload');
        ctx.reply(` Mengupload ${accounts.length} akun ke varian ${variant.name}...`);
        const response = await fetch(getInternalApiUrl(`/api/products/${product.id}/accounts`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                accounts: accounts,
                variant_id: variant.id
            })
        });

        logger.dev('[Bot] API response status:', response.status);
        logger.dev('[Bot] API response ok:', response.ok);

        const result = await response.json();
        logger.dev('[Bot] API response result:', result);

        if (result.success) {
            const importedCount = result.data?.imported_count || result.imported_count || accounts.length;
            const skippedCount = result.data?.skipped_count || result.skipped_count || 0;

            const successMessage =
                ` UPLOAD AKUN VARIAN BERHASIL\n\n` + `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` + `┊ SUKSES \n` + `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n` + `┊ Produk: ${product.name}\n` + `┊ Varian: ${variant.name}\n` + `┊ Akun diupload: ${importedCount}\n` + `┊ Akun dilewati: ${skippedCount}\n` + `┊ Stok bertambah: ${importedCount}\n` + `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` + ` Akun telah ditambahkan ke varian dan siap dijual!`;

            ctx.reply(successMessage);
            manager.pendingVariantActions = manager.pendingVariantActions || new Map();
            manager.pendingVariantActions.set(telegramId, {
                action: 'product_selected',
                product: {
                    id: product.id,
                    name: product.name
                } as DbProduct
            });
            manager.pendingBulkUploads.delete(telegramId);
            logger.dev('[Bot] Cleared bulk upload state and preserved product context for user:', telegramId);
            setTimeout(() => CallbackHandler.handleBackToProduct(ctx, manager), 2000);
        } else {
            logger.dev('[Bot] API returned error:', result.error);
            ctx.reply(` Gagal mengupload akun: ${result.error || 'Unknown error'}`);
        }
    } catch (error) {
        logger.error('Error in handleConfirmVariantAccountUpload:', error);
        ctx.reply(' Gagal mengupload akun varian. Silakan coba lagi.');
    }
}

export async function handleUploadFileToVariant(ctx: Context, variantId: string, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        const variantAction = manager.pendingVariantActions?.get(telegramId);
        if (!variantAction?.variant) {
            await ctx.editMessageText(' Data varian tidak ditemukan.');
            return;
        }

        const variant = variantAction.variant;
        const product = variantAction.product;

        let message = ` *UPLOAD FILE AKUN*\n\n`;
        message += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        message += `┊ UPLOAD FILE \n`;
        message += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        message += `┊ Varian: ${variant.name}\n`;
        message += `┊ Harga: Rp ${variant.price.toLocaleString('id-ID')}\n`;
        message += `┊ Stok saat ini: ${variant.stock_quantity || 0}\n`;
        message += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;
        message += ` *Format file yang didukung:*\n`;
        message += `• .txt atau .csv\n`;
        message += `• Satu akun per baris\n`;
        message += `• Format: email:password\n\n`;
        message += ` *Contoh isi file:*\n`;
        message += `user1@gmail.com:pass123\n`;
        message += `user2@gmail.com:pass456\n\n`;
        message += ` Kirim file untuk upload akun ke varian ini:`;

        const inlineKeyboard = [[{ text: ' Kembali', callback_data: `variant_select_${variantId.split('_')[0]}_${product.id}` }]];
        manager.pendingBulkUploads.set(telegramId, {
            type: 'variant_file_upload',
            variant: variant,
            product: product
        });

        await ctx.editMessageText(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: inlineKeyboard
            }
        });
    } catch (error) {
        logger.error('Error in handleUploadFileToVariant:', error);
        (ctx as { answerCbQuery: (text?: string) => Promise<boolean> }).answerCbQuery(' Gagal memproses upload file');
    }
}

export async function handleVariantAccountManualInput(ctx: Context, text: string, manager: TelegramBotManager) {
    try {
        const telegramId = getTelegramId(ctx);
        if (!telegramId) return;

        const bulkUploadData = manager.pendingBulkUploads.get(telegramId);
        if (!bulkUploadData || typeof bulkUploadData === 'string' || bulkUploadData.type !== 'variant_accounts') {
            ctx.reply(' Tidak ada upload varian yang sedang berlangsung.');
            return;
        }

        const { variant, product } = bulkUploadData;

        if (!variant) {
            ctx.reply(' Data varian tidak ditemukan.');
            return;
        }

        logger.dev('[Bot] Processing manual variant account input:', text.substring(0, 50) + '...');
        const accounts = await parseAccountsFromFile(text, 'manual_input.txt');

        if (accounts.length === 0) {
            ctx.reply(' Format tidak valid.\n\n Gunakan format: email:password\n\nContoh:\nuser@gmail.com:pass123\nuser2@gmail.com:pass456');
            return;
        }

        if (accounts.length > MAX_ACCOUNTS_MANUAL_INPUT) {
            ctx.reply(' Maksimal 50 akun per input manual. Gunakan upload file untuk lebih banyak akun.');
            return;
        }
        let message = ` *PREVIEW AKUN MANUAL*\n\n`;
        message += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        message += `┊ RINGKASAN \n`;
        message += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        message += `┊ Varian: ${variant.name}\n`;
        message += `┊ Total akun: ${accounts.length}\n`;
        message += `┊ Input: Manual\n`;
        message += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;
        message += ` Preview (3 pertama):\n\n`;
        accounts.slice(0, 3).forEach((account, index) => {
            message += `${index + 1}. ${account.email} : ${account.password.substring(0, 3)}***\n`;
        });

        if (accounts.length > 3) {
            message += `... dan ${accounts.length - 3} akun lainnya\n`;
        }

        message += `\n Upload ${accounts.length} akun ke varian ini?`;
        manager.pendingBulkUploads.set(telegramId, {
            type: 'variant_accounts_confirm',
            variant: variant,
            product: product,
            accounts: accounts
        });

        const keyboard = [[' Ya, Upload Semua', ' Batal Upload'], [' Kembali ke Daftar Varian']];

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantAccountManualInput:', error);
        ctx.reply(' Gagal memproses input akun.');
    }
}
