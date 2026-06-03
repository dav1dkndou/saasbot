import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager, supabaseServiceRole } from '../..';
import { ProductHandler } from '../product.handler';
import { checkStockAvailable } from '@/lib/stock';
import type { DbProduct, DbVariant, InlineKeyboard } from '../../types';
import { answerCbQuery } from './shared';
import { showVariantConfirmation as showVariantConfirmationFromCartOrder } from './cart-order';

export async function handleVariantSelection(ctx: Context, callbackData: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }
        const mappingKey = `${telegramUserId}_${callbackData}`;
        const mapping = manager.variantMappings.get(mappingKey);

        if (!mapping) {
            ctx.reply(' Mapping varian tidak ditemukan. Silakan pilih produk lagi.');
            return;
        }

        const { productId, variantId } = mapping;
        logger.dev('[Bot] Variant selected:', { productId, variantId });
        const { data: product, error: productError } = await supabaseServiceRole.from('products').select('*').eq('id', productId).eq('status', 'active').single();

        if (productError || !product) {
            ctx.reply(' Produk tidak ditemukan atau tidak aktif.');
            return;
        }
        const { data: variant, error: variantError } = await supabaseServiceRole.from('product_variants').select('*').eq('id', variantId).eq('product_id', productId).eq('is_active', true).single();

        if (variantError || !variant) {
            ctx.reply(' Varian tidak ditemukan atau tidak aktif.');
            return;
        }
        if (variant.stock_quantity <= 0) {
            ctx.reply(' Varian ini telah habis terjual.');
            return;
        }
        if (telegramUserId) {
            manager.pendingOrders.set(telegramUserId, {
                product: product,
                variant: variant,
                quantity: 1,
                total: variant.price
            });
        }
        manager.variantMappings.delete(mappingKey);
        await ProductHandler.showProductDetailWithQuantity(ctx, product, variant, 1);
    } catch (error) {
        logger.error('Error in handleVariantSelection:', error);
        ctx.editMessageText(' Gagal memproses pilihan varian.');
    }
}

export async function handleVariantCallbackSelection(ctx: Context, nomor: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            answerCbQuery(ctx, ' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        logger.dev('[Bot] Processing variant callback selection:', nomor);
        const variantMap = manager.variantMappings.get(`${telegramUserId}_variants`);
        if (!variantMap || !variantMap.variants) {
            answerCbQuery(ctx, ' Daftar varian tidak ditemukan.');
            return;
        }

        const idx = parseInt(nomor) - 1;
        const variants = variantMap.variants;

        if (idx < 0 || idx >= variants.length) {
            answerCbQuery(ctx, ' Nomor varian tidak valid.');
            return;
        }

        const variant = variants[idx];

        logger.dev('[Bot] Selected variant via callback:', {
            variant: variant.name,
            price: variant.price
        });
        const productId = variantMap.nomor;
        const { data: product, error: productError } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

        if (productError || !product) {
            answerCbQuery(ctx, ' Produk tidak ditemukan.');
            return;
        }
        const { data: latestVariant, error: latestVariantError } = await supabaseServiceRole
            .from('product_variants')
            .select('*')
            .eq('id', variant.id)
            .eq('product_id', product.id)
            .eq('is_active', true)
            .single();

        if (latestVariantError || !latestVariant) {
            answerCbQuery(ctx, ' Varian tidak ditemukan atau tidak aktif.');
            return;
        }

        let actualStock = 0;
        try {
            const stockCheck = await checkStockAvailable(supabaseServiceRole, {
                productId: product.id,
                variantId: latestVariant.id,
                productType: product.product_type,
                qty: 1
            });
            actualStock = stockCheck.available;
        } catch (_e) {
            actualStock = latestVariant.stock_quantity || 0;
        }

        logger.dev('[Bot] Stock check result:', { actualStock });
        if (actualStock <= 0) {
            answerCbQuery(ctx, ' Stok varian habis.');
            return;
        }
        manager.variantMappings.delete(`${telegramUserId}_variants`);
        logger.dev('[Bot] Cleared variant mapping for callback user:', telegramUserId);
        manager.pendingOrders.set(telegramUserId, {
            product: product,
            variant: latestVariant,
            quantity: 1,
            total: latestVariant.price
        });
        logger.dev('[Bot] Set pending order for callback user:', telegramUserId);
        await showVariantConfirmation(ctx, product, latestVariant, 1, manager, true);
    } catch (error) {
        logger.error('Error in handleVariantCallbackSelection:', error);
        ctx.reply(' Gagal memproses pilihan varian.');
    }
}

export async function handleVariantPagination(ctx: Context, productId: string, pageNumber: number, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Admin variant pagination:', { productId, pageNumber });
        const { data: product } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

        if (!product) {
            answerCbQuery(ctx, ' Produk tidak ditemukan.');
            return;
        }

        const { data: variants } = await supabaseServiceRole.from('product_variants').select('*').eq('product_id', productId).eq('is_active', true).order('created_at', { ascending: false });

        if (!variants || variants.length === 0) {
            answerCbQuery(ctx, ' Tidak ada varian untuk produk ini.');
            return;
        }

        await updateVariantsMessage(ctx, product, variants, pageNumber, manager);
    } catch (error) {
        logger.error('[Bot] Error in handleVariantPagination:', error);
        answerCbQuery(ctx, ' Gagal memuat varian.');
    }
}

export async function handleCustomerVariantPagination(ctx: Context, productId: string, pageNumber: number, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Customer variant pagination:', { productId, pageNumber });
        const { data: product } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

        if (!product) {
            answerCbQuery(ctx, ' Produk tidak ditemukan.');
            return;
        }

        await ProductHandler.showProductVariants(ctx, product, manager, true, pageNumber);
    } catch (error) {
        logger.error('[Bot] Error in handleCustomerVariantPagination:', error);
        answerCbQuery(ctx, ' Gagal memuat varian.');
    }
}

export async function handleShowAllVariants(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const pendingVariantAction = manager.pendingVariantActions?.get(telegramUserId);
        if (!pendingVariantAction) {
            ctx.reply(' Tidak ada aksi varian yang sedang berlangsung.');
            return;
        }

        const product = pendingVariantAction.product;
        const variants = pendingVariantAction.variants;

        if (!Array.isArray(variants) || variants.length === 0) {
            ctx.reply(' Tidak ada varian untuk ditampilkan.');
            return;
        }

        const itemsPerPage = 10;
        const totalPages = Math.ceil(variants.length / itemsPerPage);

        let message = ` *PILIH VARIAN*\n\n╭ - - - - - - - - - - - - - - - - - - - - - ╮\n┊ PRODUK \n┊ - - - - - - - - - - - - - - - - - - - - - ┊\n┊ Nama: ${product.name}\n┊ Jumlah Varian: ${variants.length}\n╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;

        const startIdx = 0;
        const endIdx = Math.min(itemsPerPage, variants.length);

        message += variants.slice(startIdx, endIdx).map((v, idx) => {
            const variantNumber = idx + 1;
            return ` ${variantNumber}. ${v.name} - Rp ${v.price.toLocaleString('id-ID')}`;
        }).join('\n');

        if (variants.length > itemsPerPage) {
            message += ` \n\n Halaman 1 dari ${totalPages}`;
        }

        const keyboard: InlineKeyboard = [];

        for (let i = 0; i < Math.min(5, endIdx); i++) {
            keyboard.push([{ text: `${i + 1}`, callback_data: `variant_number_${i + 1}` }]);
        }

        if (variants.length > itemsPerPage) {
            keyboard.push([{ text: ' Halaman Berikutnya >', callback_data: `variant_page_${startIdx / itemsPerPage + 1}_${product.id}` }]);
        }

        keyboard.push([{ text: ' Batal', callback_data: 'back_to_menu' }]);

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: keyboard
            }
        });
    } catch (error) {
        logger.error('Error in handleShowAllVariants:', error);
        ctx.reply(' Gagal menampilkan daftar varian.');
    }
}

export async function handleAddVariantFromStock(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const orderInfo = manager.pendingOrders.get(telegramUserId);
        if (!orderInfo) {
            ctx.reply(' Tidak ada pesanan aktif.');
            return;
        }

        await ProductHandler.showProductVariants(ctx, orderInfo.product, manager, true);
    } catch (error) {
        logger.error('Error in handleAddVariantFromStock:', error);
        ctx.reply(' Gagal menampilkan varian.');
    }
}

export async function handleVariantSelectionFromInline(ctx: Context, variantNumber: string, productId: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const { data: product } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();
        if (!product) {
            ctx.reply(' Produk tidak ditemukan.');
            return;
        }

        const { data: variants } = await supabaseServiceRole.from('product_variants').select('*').eq('product_id', productId).eq('is_active', true).order('created_at');

        if (!variants || variants.length === 0) {
            ctx.reply(' Tidak ada varian untuk produk ini.');
            return;
        }

        const idx = parseInt(variantNumber) - 1;
        if (idx < 0 || idx >= variants.length) {
            ctx.reply(' Nomor varian tidak valid.');
            return;
        }

        const variant = variants[idx];

        manager.pendingOrders.set(telegramUserId, {
            product: product,
            variant: variant,
            quantity: 1,
            total: variant.price
        });

        await showVariantConfirmation(ctx, product, variant, 1, manager, false);
    } catch (error) {
        logger.error('Error in handleVariantSelectionFromInline:', error);
        ctx.reply(' Gagal memproses pilihan varian.');
    }
}

export async function handleRefreshVariants(ctx: Context, productId: string, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Refreshing variants for product:', productId);
        const { data: product } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

        if (!product) {
            answerCbQuery(ctx, ' Produk tidak ditemukan.');
            return;
        }

        const telegramUserId = ctx.from?.id;
        const variantContext = telegramUserId ? manager.variantMappings.get(`${telegramUserId}_variants`) : null;
        const preferredPage =
            variantContext && variantContext.nomor === productId && Number.isFinite(variantContext.current_page)
                ? Math.max(1, Number(variantContext.current_page))
                : 1;

        await ProductHandler.showProductVariants(ctx, product, manager, true, preferredPage);
    } catch (error) {
        logger.error('[Bot] Error in handleRefreshVariants:', error);
        answerCbQuery(ctx, ' Gagal memperbarui varian.');
    }
}

export async function handleRefreshVariantsAdmin(ctx: Context, productId: string, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Refreshing variants for admin product:', productId);
        const { data: product } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

        if (!product) {
            answerCbQuery(ctx, ' Produk tidak ditemukan.');
            return;
        }

        const { data: variants } = await supabaseServiceRole.from('product_variants').select('*').eq('product_id', productId).eq('is_active', true).order('created_at');

        if (!variants || variants.length === 0) {
            answerCbQuery(ctx, ' Tidak ada varian.');
            return;
        }

        await updateVariantsMessage(ctx, product, variants, 1, manager);
    } catch (error) {
        logger.error('[Bot] Error in handleRefreshVariantsAdmin:', error);
        answerCbQuery(ctx, ' Gagal memperbarui varian.');
    }
}

export async function updateVariantsMessage(ctx: Context, product: DbProduct, variants: DbVariant[], currentPage: number = 1, _manager: TelegramBotManager) {
    try {
        const itemsPerPage = 5;
        const totalPages = Math.ceil(variants.length / itemsPerPage);
        const validPage = Math.max(1, Math.min(currentPage, totalPages));
        const startIdx = (validPage - 1) * itemsPerPage;
        const endIdx = Math.min(startIdx + itemsPerPage, variants.length);
        const pageVariants = variants.slice(startIdx, endIdx);

        let message = ` *KELOLA VARIAN*\n\n╭ - - - - - - - - - - - - - - - - - - - - - ╮\n┊ PRODUK \n┊ - - - - - - - - - - - - - - - - - - - - - ┊\n┊ Nama: ${product.name}\n┊ Total Varian: ${variants.length}\n╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n *DAFTAR VARIAN*\n`;

        pageVariants.forEach((variant, idx) => {
            const variantNumber = startIdx + idx + 1;
            message += ` \n${variantNumber}. ${variant.name}\n   Harga: Rp ${variant.price.toLocaleString('id-ID')}\n   Stok: ${variant.stock_quantity}`;
        });

        message += ` \n\n Halaman ${validPage} dari ${totalPages}`;

        const keyboard: InlineKeyboard = [];

        if (validPage > 1) {
            keyboard.push([{ text: ' Halaman Sebelumnya', callback_data: `admin_variant_page_${validPage - 1}_${product.id}` }]);
        }

        if (validPage < totalPages) {
            keyboard.push([{ text: ' Halaman Berikutnya >', callback_data: `admin_variant_page_${validPage + 1}_${product.id}` }]);
        }

        keyboard.push([{ text: ' Refresh', callback_data: `refresh_variants_admin_${product.id}` }]);
        keyboard.push([{ text: ' Kembali', callback_data: 'back_to_menu' }]);

        if (ctx.callbackQuery?.message) {
            await ctx.editMessageText(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: keyboard
                }
            });
        } else {
            await ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: keyboard
                }
            });
        }
    } catch (error) {
        logger.error('[Bot] Error in updateVariantsMessage:', error);
        throw error;
    }
}

export async function updateCustomerVariantsMessage(ctx: Context, product: DbProduct, variants: DbVariant[], currentPage: number = 1, _manager: TelegramBotManager) {
    try {
        const itemsPerPage = 5;
        const totalPages = Math.ceil(variants.length / itemsPerPage);
        const validPage = Math.max(1, Math.min(currentPage, totalPages));
        const startIdx = (validPage - 1) * itemsPerPage;
        const endIdx = Math.min(startIdx + itemsPerPage, variants.length);
        const pageVariants = variants.slice(startIdx, endIdx);

        let message = ` *PILIH VARIAN*\n\n╭ - - - - - - - - - - - - - - - - - - - - - ╮\n┊ PRODUK \n┊ - - - - - - - - - - - - - - - - - - - - - ┊\n┊ Nama: ${product.name}\n┊ Total Varian: ${variants.length}\n╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n *DAFTAR VARIAN*\n`;

        pageVariants.forEach((variant, idx) => {
            const variantNumber = startIdx + idx + 1;
            message += ` \n${variantNumber}. ${variant.name}\n   Harga: Rp ${variant.price.toLocaleString('id-ID')}\n   Stok: ${variant.stock_quantity}`;
        });

        message += ` \n\n Halaman ${validPage} dari ${totalPages}`;

        const keyboard: InlineKeyboard = [];

        if (validPage > 1) {
            keyboard.push([{ text: ' Halaman Sebelumnya', callback_data: `variant_page_${validPage - 1}_${product.id}` }]);
        }

        if (validPage < totalPages) {
            keyboard.push([{ text: ' Halaman Berikutnya >', callback_data: `variant_page_${validPage + 1}_${product.id}` }]);
        }

        keyboard.push([{ text: ' Refresh', callback_data: `refresh_variants_${product.id}` }]);
        keyboard.push([{ text: ' Kembali', callback_data: 'back_to_menu' }]);

        if (ctx.callbackQuery?.message) {
            await ctx.editMessageText(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: keyboard
                }
            });
        } else {
            await ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: keyboard
                }
            });
        }
    } catch (error) {
        logger.error('[Bot] Error in updateCustomerVariantsMessage:', error);
        throw error;
    }
}

export async function showVariantConfirmation(ctx: Context, product: DbProduct, variant: DbVariant, quantity: number, manager: TelegramBotManager, editMode: boolean = false) {
    return showVariantConfirmationFromCartOrder(ctx, product, variant, quantity, manager, editMode);
}
