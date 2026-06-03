import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { ProductHandler } from '../product.handler';

type MenuCallbackMap = {
    [key: string]: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
};

const menuCallbacks: MenuCallbackMap = {};

export async function handleMenuCallback(ctx: Context, callbackData: string, manager: TelegramBotManager) {
    try {
        const handler = menuCallbacks[callbackData];
        if (handler) {
            await handler(ctx, manager);
        } else {
            logger.dev('[Bot] Unknown menu callback:', callbackData);
        }
    } catch (error) {
        logger.error('Error in handleMenuCallback:', error);
        ctx.reply(' Terjadi kesalahan pada menu.');
    }
}

export async function handleCategorySelection(ctx: Context, category: string, manager: TelegramBotManager) {
    try {
        if (ctx.callbackQuery?.message) {
            await ctx.editMessageText(' Loading produk...', {
                reply_markup: { inline_keyboard: [] }
            });
        }

        if (category === 'all') {
            await ProductHandler.handleAllProducts(ctx, true, 1, manager);
        } else {
            await ProductHandler.handleProductsByCategory(ctx, category, manager);
        }
    } catch (error) {
        logger.error('[Bot] Error in handleCategorySelection:', error);
        ctx.reply(' Gagal memuat kategori produk.');
    }
}

export async function handleBackToMenu(ctx: Context, manager: TelegramBotManager) {
    try {
        const { MessagingHandler } = await import('../messaging.handler');
        await MessagingHandler.showMainMenu(ctx, manager);
    } catch (error) {
        logger.error('[Bot] Error in handleBackToMenu:', error);
        ctx.reply(' Gagal kembali ke menu.');
    }
}

export async function handleBackToProduct(ctx: Context, manager: TelegramBotManager) {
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

        const { ProductHandler: PH } = await import('../product.handler');
        await PH.showProductDetailWithQuantity(ctx, orderInfo.product, orderInfo.variant ?? null, orderInfo.quantity);
    } catch (error) {
        logger.error('Error in handleBackToProduct:', error);
        ctx.reply(' Gagal kembali ke produk.');
    }
}
