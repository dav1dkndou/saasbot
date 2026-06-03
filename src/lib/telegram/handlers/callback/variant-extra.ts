import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager, supabaseServiceRole } from '../..';
import { checkStockAvailable } from '@/lib/stock';
import { setPendingBulkUploadState } from './shared';
import { showVariantConfirmation } from './cart-order';
import type { DbVariant, VariantMap, VariantSelectionContext } from '../../types';

export async function handleVariantNumberSelection(ctx: Context, nomor: string, variantMap: VariantSelectionContext, manager: TelegramBotManager) {
    try {
        const idx = parseInt(nomor) - 1;
        const variants = variantMap.variants;

        if (idx < 0 || idx >= variants.length) {
            ctx.reply(' Nomor varian tidak valid.');
            return;
        }

        const variant = variants[idx];
        const productId = variantMap.nomor;
        const { data: product, error: productError } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

        if (productError || !product) {
            logger.error(' [Bot] Product not found:', productError);
            ctx.reply(' Produk tidak ditemukan.');
            return;
        }
        let actualStock = 0;
        try {
            const stockCheck = await checkStockAvailable(supabaseServiceRole, {
                productId: product.id,
                variantId: variant.id,
                productType: product.product_type,
                qty: 1
            });
            actualStock = stockCheck.available;
        } catch (e) {
            logger.error(' [Bot] Stock check failed:', e);
            actualStock = variant.stock_quantity || 0;
        }
        if (actualStock <= 0) {
            ctx.reply(' Maaf, varian ini sedang habis stok.');
            return;
        }
        const telegramUserId = ctx.from?.id;
        if (telegramUserId) {
            manager.variantMappings.delete(`${telegramUserId}_variants`);
            manager.pendingOrders.set(telegramUserId, {
                product: product,
                variant: variant,
                quantity: 1,
                total: variant.price
            });
        }
        await showVariantConfirmation(ctx, product, variant, 1, manager, false);
    } catch (error) {
        logger.error('Error in handleVariantNumberSelection:', error);
        ctx.reply(' Gagal memproses pilihan varian.');
    }
}

export async function handleVariantSelectionForAccounts(ctx: Context, nomor: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) return;

        const variantAction = manager.pendingVariantActions?.get(telegramUserId);
        if (!variantAction?.variants) {
            ctx.reply(' Data varian tidak ditemukan.');
            return;
        }

        const selectedVariant = (variantAction.variants as VariantMap)[nomor];
        if (!selectedVariant) {
            ctx.reply(' Nomor varian tidak valid.');
            return;
        }

        const message =
            ` UPLOAD AKUN VARIAN\n\n` +
            `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` +
            `┊ VARIAN TERPILIH \n` +
            `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n` +
            `┊ Produk: ${variantAction.product.name}\n` +
            `┊ Varian: ${selectedVariant.name}\n` +
            `┊ Harga: Rp ${selectedVariant.price.toLocaleString('id-ID')}\n` +
            `┊ Stok saat ini: ${selectedVariant.stock_quantity}\n` +
            `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` +
            ` Kirim file TXT/CSV berisi akun untuk varian ini\n\n` +
            ` Format yang didukung:\n` +
            `• email|password\n` +
            `• email:password\n` +
            `• email,password\n` +
            `• email;password\n` +
            `• email password (spasi)\n` +
            `• email[tab]password\n\n` +
            ` Contoh file:\n` +
            `email221@example.com|passwordBB28C\n` +
            `email222@example.com|passwordCC29D\n` +
            `email223@example.com|passwordDD30E\n\n` +
            ` Tips:\n` +
            `• Satu akun per baris\n` +
            `• Maksimal 1000 akun per upload\n` +
            `• File akan divalidasi sebelum disimpan`;
        setPendingBulkUploadState(manager, telegramUserId, {
            type: 'variant_accounts',
            variant: {
                id: selectedVariant.id,
                name: selectedVariant.name,
                price: selectedVariant.price,
                stock_quantity: selectedVariant.stock_quantity
            },
            product: {
                id: variantAction.product.id,
                name: variantAction.product.name
            },
            timestamp: Date.now()
        });

        const keyboard = [[' Batal Upload', ' Pilih Varian Lain']];

        ctx.reply(message, {
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantSelectionForAccounts:', error);
        ctx.reply(' Gagal memproses pilihan varian.');
    }
}

export async function handleVariantSelectionFromList(ctx: Context, text: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) return;

        const variantAction = manager.pendingVariantActions?.get(telegramUserId);
        if (!variantAction?.variants) {
            ctx.reply(' Data varian tidak ditemukan.');
            return;
        }

        const variantsRecord = variantAction.variants as VariantMap;
        let selectedVariant = variantsRecord[text];
        if (!selectedVariant) {
            const number = text.trim();
            selectedVariant = variantsRecord[number];
        }

        if (!selectedVariant) {
            ctx.reply(' Varian tidak ditemukan. Silakan pilih dari keyboard atau ketik nomor yang valid.');
            return;
        }

        const message =
            ` UPLOAD AKUN VARIAN\n\n` +
            `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` +
            `┊ VARIAN TERPILIH \n` +
            `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n` +
            `┊ Produk: ${variantAction.product.name}\n` +
            `┊ Varian: ${selectedVariant.name}\n` +
            `┊ Harga: Rp ${selectedVariant.price.toLocaleString('id-ID')}\n` +
            `┊ Stok saat ini: ${selectedVariant.stock_quantity}\n` +
            `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` +
            ` Kirim file TXT/CSV berisi akun untuk varian ini\n\n` +
            ` Format yang didukung:\n` +
            `• email|password\n` +
            `• email:password\n` +
            `• email,password\n` +
            `• email;password\n` +
            `• email password (spasi)\n` +
            `• email[tab]password\n\n` +
            ` Contoh file:\n` +
            `email221@example.com|passwordBB28C\n` +
            `email222@example.com|passwordCC29D\n` +
            `email223@example.com|passwordDD30E\n\n` +
            ` Tips:\n` +
            `• Satu akun per baris\n` +
            `• Maksimal 1000 akun per upload\n` +
            `• File akan divalidasi sebelum disimpan`;
        setPendingBulkUploadState(manager, telegramUserId, {
            type: 'variant_accounts',
            variant: {
                id: selectedVariant.id,
                name: selectedVariant.name,
                price: selectedVariant.price,
                stock_quantity: selectedVariant.stock_quantity
            },
            product: {
                id: variantAction.product.id,
                name: variantAction.product.name
            },
            timestamp: Date.now()
        });

        const keyboard = [[' Batal Upload', ' Kembali ke Daftar Varian']];

        ctx.reply(message, {
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantSelectionFromList:', error);
        ctx.reply(' Gagal memproses pilihan varian.');
    }
}

export async function handleUploadAccountsToVariant(ctx: Context, variantId: string, manager: TelegramBotManager) {
    try {
        const telegramId = ctx.from?.id;
        if (!telegramId) return;

        const variantAction = manager.pendingVariantActions?.get(telegramId);
        if (!variantAction?.variant) {
            ctx.reply(' Data varian tidak ditemukan.');
            return;
        }

        const variant = variantAction.variant as DbVariant;
        const product = variantAction.product;

        let message = ` *UPLOAD AKUN VARIAN*\n\n`;
        message += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
        message += `┊ UPLOAD MANUAL \n`;
        message += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
        message += `┊ Varian: ${variant.name}\n`;
        message += `┊ Harga: Rp ${variant.price.toLocaleString('id-ID')}\n`;
        message += `┊ Stok saat ini: ${variant.stock_quantity || 0}\n`;
        message += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;
        message += ` *Format input akun:*\n`;
        message += `Email:Password\n\n`;
        message += ` *Contoh:*\n`;
        message += `user@gmail.com:password123\n\n`;
        message += `Ketik akun yang ingin diupload:`;

        const inlineKeyboard = [[{ text: ' Kembali', callback_data: `variant_select_${variantId.split('_')[0]}_${product.id}` }]];
        manager.pendingBulkUploads.set(telegramId, {
            type: 'variant_manual_input',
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
        logger.error('Error in handleUploadAccountsToVariant:', error);
        ctx.reply(' Gagal memproses upload');
    }
}

export async function handleVariantManagement(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = ctx.from?.id;
        if (!telegramId || !manager.adminUsers.has(telegramId)) {
            ctx.reply(' Anda tidak memiliki akses admin.');
            return;
        }

        const message =
            ` *KELOLA VARIAN PRODUK*\n\n` +
            `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` +
            `┊ MANAJEMEN VARIAN \n` +
            `┊ - - - - - - - - - - - - - - - - - - - - - \n` +
            `┊ Kelola varian produk untuk memberikan \n` +
            `┊ pilihan yang lebih beragam kepada \n` +
            `┊ customer Anda. \n` +
            `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` +
            ` *Pilih aksi yang ingin dilakukan:*`;

        const keyboard = [[' Tambah Varian', ' Upload Bulk Varian'], [' Lihat Semua Varian', 'Refresh Data'], [' Kembali ke Admin Panel']];

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantManagement:', error);
        ctx.reply(' Gagal memuat menu kelola varian.');
    }
}
