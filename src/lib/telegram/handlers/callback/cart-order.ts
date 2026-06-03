import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager, supabaseServiceRole } from '../..';
import { checkStockAvailable } from '@/lib/stock';
import { ProductHandler } from '../product.handler';
import type { DbProduct, DbVariant, InlineKeyboard, InlineKeyboardRow } from '../../types';
import { answerCbQuery, formatJakartaTime } from './shared';

export async function handleQuantityAdjustment(ctx: Context, action: 'increase' | 'decrease', manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const orderInfo = manager.pendingOrders.get(telegramUserId);
        if (!orderInfo) {
            ctx.reply(' Tidak ada produk yang sedang dipilih.');
            return;
        }

        const product = orderInfo.product;
        const variant = orderInfo.variant;
        const currentQuantity = orderInfo.quantity;
        let maxStock = 0;
        try {
            const stockCheck = await checkStockAvailable(supabaseServiceRole, {
                productId: product.id,
                variantId: variant?.id || null,
                productType: product.product_type,
                qty: 1
            });
            maxStock = stockCheck.available;
        } catch (e) {
            logger.error(' [Bot] Stock check failed in quantity adjustment:', e);
            maxStock = variant ? variant.stock_quantity || 0 : product.product_type === 'digital' ? product.available_accounts || 0 : product.stock || 0;
        }

        let newQuantity = currentQuantity;
        if (action === 'increase' && currentQuantity < maxStock) {
            newQuantity = currentQuantity + 1;
        } else if (action === 'decrease' && currentQuantity > 1) {
            newQuantity = currentQuantity - 1;
        }

        if (newQuantity !== currentQuantity) {
            const unitPrice = variant ? variant.price : product.price;
            manager.pendingOrders.set(telegramUserId, {
                ...orderInfo,
                quantity: newQuantity,
                total: unitPrice * newQuantity
            });
            await ProductHandler.showProductDetailWithQuantity(ctx, product, variant ?? null, newQuantity);
        }
    } catch (error) {
        logger.error('Error in handleQuantityAdjustment:', error);
        ctx.reply(' Gagal mengubah jumlah.');
    }
}

export async function handleQuantityAdjustmentCallback(ctx: Context, userId: string, action: 'increase' | 'decrease', amount: number = 1, manager: TelegramBotManager) {
    try {
        const telegramUserId = parseInt(userId);
        if (!telegramUserId) {
            answerCbQuery(ctx, ' Tidak dapat mengidentifikasi pengguna.');
            return;
        }
        const orderInfo = manager.pendingOrders.get(telegramUserId);
        if (!orderInfo) {
            answerCbQuery(ctx, ' Tidak ada pesanan yang sedang diproses.');
            return;
        }

        const { product, variant } = orderInfo;
        const currentQuantity = orderInfo.quantity;
        let maxStock = 0;
        try {
            const stockCheck = await checkStockAvailable(supabaseServiceRole, {
                productId: product.id,
                variantId: variant?.id || null,
                productType: product.product_type,
                qty: 1
            });
            maxStock = stockCheck.available;
        } catch (e) {
            logger.error(' [Bot] Stock check failed in quantity adjustment callback:', e);
            maxStock = variant ? variant.stock_quantity || 0 : product.product_type === 'digital' ? product.available_accounts || 0 : product.stock || 0;
        }
        let newQuantity = currentQuantity;
        if (action === 'increase') {
            newQuantity = currentQuantity + amount;
            if (newQuantity > maxStock) {
                newQuantity = maxStock;
            }
        } else if (action === 'decrease') {
            newQuantity = currentQuantity - amount;
            if (newQuantity < 1) {
                newQuantity = 1;
            }
        }
        if (newQuantity < 1) {
            newQuantity = 1;
        }
        if (newQuantity > maxStock) {
            newQuantity = maxStock;
        }

        if (newQuantity !== currentQuantity) {
            if (!variant) {
                answerCbQuery(ctx, ' Data varian tidak ditemukan.');
                return;
            }
            manager.pendingOrders.set(telegramUserId, {
                product: product,
                variant: variant,
                quantity: newQuantity,
                total: variant.price * newQuantity
            });
            const { showVariantConfirmation } = await import('./cart-order');
            await showVariantConfirmation(ctx, product, variant, newQuantity, manager, true);
            const diff = Math.abs(newQuantity - currentQuantity);
            const direction = newQuantity > currentQuantity ? '+' : '-';
            answerCbQuery(ctx, ` Qty ${direction}${diff} -> ${newQuantity}`);
        } else {
            if (action === 'increase') {
                if (currentQuantity >= maxStock) {
                    answerCbQuery(ctx, ` Stok maksimal: ${maxStock}`);
                } else {
                    answerCbQuery(ctx, ' Stok tidak mencukupi');
                }
            } else {
                answerCbQuery(ctx, ' Minimal pembelian 1 item');
            }
        }
    } catch (error) {
        logger.error('Error in handleQuantityAdjustmentCallback:', error);
        answerCbQuery(ctx, ' Gagal mengubah jumlah.');
    }
}

export async function handleBackToVariants(ctx: Context, userId: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = parseInt(userId);
        if (!telegramUserId || ctx.from?.id !== telegramUserId) {
            answerCbQuery(ctx, ' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const orderInfo = manager.pendingOrders.get(telegramUserId);
        if (!orderInfo || !orderInfo.product) {
            answerCbQuery(ctx, ' Tidak ada produk yang dipilih.');
            return;
        }

        answerCbQuery(ctx, ' Kembali ke pilihan variant...');
        await ProductHandler.showProductVariants(ctx, orderInfo.product, manager, true);
    } catch (error) {
        logger.error('Error in handleBackToVariants:', error);
        answerCbQuery(ctx, ' Gagal kembali ke pilihan variant.');
    }
}

export async function handleCancelOrderCallback(ctx: Context, manager: TelegramBotManager) {
    try {
        await ctx.answerCbQuery('Membatalkan order...');

        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            await ctx.answerCbQuery(' Tidak dapat mengidentifikasi pengguna');
            return;
        }
        const paymentInfo = manager.pendingPayments.get(telegramUserId);
        if (paymentInfo && paymentInfo.invoice) {
            try {
                const isBalanceTopup = paymentInfo.transaction_type === 'balance_topup';
                logger.dev('[Bot] Cancelling transaction in database:', {
                    invoice: paymentInfo.invoice,
                    type: isBalanceTopup ? 'topup' : 'order'
                });

                if (isBalanceTopup) {
                    const { data: transaction } = await supabaseServiceRole.from('customer_balance_transactions').select('id, metadata').eq('metadata->>sekalipay_invoice', paymentInfo.invoice).eq('reference_type', 'top_up').maybeSingle();

                    if (transaction) {
                        const { error: updateError } = await supabaseServiceRole
                            .from('customer_balance_transactions')
                            .update({
                                metadata: {
                                    ...transaction.metadata,
                                    payment_status: 'cancelled',
                                    cancelled_at: new Date().toISOString(),
                                    cancelled_by: 'user'
                                }
                            })
                            .eq('id', transaction.id);

                        if (updateError) {
                            logger.error(' [Bot] Failed to update topup status:', updateError);
                        } else {
                            logger.dev('[Bot] Topup transaction marked as cancelled');
                        }
                    }
                } else {
                    const { data: order } = await supabaseServiceRole.from('orders').select('id').or(`metadata->>sakurupiah_trx_id.eq.${paymentInfo.invoice},metadata->>sekalipay_invoice.eq.${paymentInfo.invoice}`).maybeSingle();

                    if (order) {
                        const { error: updateError } = await supabaseServiceRole
                            .from('orders')
                            .update({
                                status: 'cancelled',
                                payment_status: 'failed',
                                updated_at: new Date().toISOString()
                            })
                            .eq('id', order.id);

                        if (updateError) {
                            logger.error(' [Bot] Failed to update order status:', updateError);
                        } else {
                            logger.dev('[Bot] Order status updated to cancelled/failed');
                        }
                    }
                }
            } catch (dbError) {
                logger.error(' [Bot] Database update error:', dbError);
            }
        }
        manager.pendingPayments.delete(telegramUserId);
        manager.pendingOrders.delete(telegramUserId);
        if (paymentInfo && paymentInfo.invoice) {
            const { stopAutomaticPaymentPolling } = await import('./payment');
            stopAutomaticPaymentPolling(paymentInfo.invoice, manager);
        }
        if (manager.pollingTimers) {
            manager.pollingTimers.forEach((value: NodeJS.Timeout, invoice: string) => {
                if (invoice.includes(telegramUserId.toString())) {
                    clearTimeout(value);
                    manager.pollingTimers.delete(invoice);
                }
            });
        }
        const messageContext = manager.paymentMessageContext.get(telegramUserId);
        if (messageContext && messageContext.messageId && messageContext.chatId) {
            try {
                await ctx.telegram.deleteMessage(messageContext.chatId, messageContext.messageId);
                manager.paymentMessageContext.delete(telegramUserId);
                logger.dev('[Bot] Deleted invoice QR message after cancellation');
            } catch (deleteError) {
                logger.error(' [Bot] Failed to delete invoice message:', deleteError);
            }
        }

        await ctx.reply('Order berhasil dibatalkan. Silakan pilih menu lain:', {
            parse_mode: 'Markdown',
            reply_markup: await manager.getStandardKeyboard(ctx)
        });
    } catch (error) {
        logger.error('Error in handleCancelOrderCallback:', error);
        await ctx.answerCbQuery(' Gagal membatalkan order');
    }
}

export async function showVariantConfirmation(ctx: Context, product: DbProduct, variant: DbVariant, quantity: number, manager: TelegramBotManager, editMode: boolean = false) {
    try {
        const produk_nama = product.name;
        const variant_nama = variant.name;
        const minOrder = variant.min_order || 1;
        const actualQuantity = Math.max(quantity, minOrder);
        let stok_int = 0;
        try {
            const stockCheck = await checkStockAvailable(supabaseServiceRole, {
                productId: product.id,
                variantId: variant.id,
                productType: product.product_type,
                qty: 1
            });
            stok_int = stockCheck.available;
        } catch (e) {
            logger.error(' [Bot] Stock check failed in confirmation:', variant.id, e);
            stok_int = variant.stock_quantity || 0;
        }
        const { unitPrice, totalPrice } = manager.calculateBulkPrice(variant, actualQuantity);
        const variantDescription = variant.description || '';
        const productDescription = product.description || '';
        const description = variantDescription || productDescription;
        const deskripsi_info = description ? `<b>Deskripsi:</b> ${description}\n` : '';

        const _now = `${formatJakartaTime()} WIB`;

        let message = '<blockquote>KONFIRMASI PESANAN</blockquote>\n\n';
        message += `<b>Produk:</b> ${produk_nama}\n`;
        message += `<b>Variasi:</b> ${variant_nama} ${actualQuantity}PCS\n`;
        message += deskripsi_info;
        message += manager.formatBulkPricingDisplay(variant, actualQuantity);

        message += `\n<b>Stok tersedia:</b> ${stok_int}\n`;
        message += `<b>Min Order:</b> ${minOrder}\n\n`;
        message += `<b>Jumlah Pesanan:</b> x${actualQuantity}\n`;
        message += `<b>Harga satuan:</b> Rp. ${unitPrice.toLocaleString('id-ID')}\n`;
        message += `<b>Total Pembayaran:</b> Rp. ${totalPrice.toLocaleString('id-ID')}\n`;
        if (stok_int <= 0) {
            message += '\n Produk ini sedang habis stok';
        } else if (stok_int <= 3) {
            message += `\n Stok terbatas: hanya tersisa ${stok_int} item`;
        }
        const inlineKeyboard: InlineKeyboard = [];
        const telegramUserId = ctx.from?.id;
        if (telegramUserId) {
            manager.pendingOrders.set(telegramUserId, {
                product: product,
                variant: variant,
                quantity: actualQuantity,
                total: totalPrice
            });
        }
        const row1: InlineKeyboardRow = [];
        if (actualQuantity > minOrder) {
            row1.push({ text: '-1', callback_data: `qty_dec_1_${telegramUserId}` });
        } else {
            row1.push({ text: '-1 X', callback_data: 'qty_disabled' });
        }

        if (actualQuantity > minOrder + 4) {
            row1.push({ text: '-5', callback_data: `qty_dec_5_${telegramUserId}` });
        } else {
            row1.push({ text: '-5 X', callback_data: 'qty_disabled' });
        }
        if (actualQuantity + 1 <= stok_int) {
            row1.push({ text: '+1', callback_data: `qty_inc_1_${telegramUserId}` });
        } else {
            row1.push({ text: '+1 X', callback_data: 'qty_disabled' });
        }

        if (actualQuantity + 5 <= stok_int) {
            row1.push({ text: '+5', callback_data: `qty_inc_5_${telegramUserId}` });
        } else {
            row1.push({ text: '+5 X', callback_data: 'qty_disabled' });
        }

        inlineKeyboard.push(row1);
        const row2: InlineKeyboardRow = [];
        if (actualQuantity > minOrder + 9) {
            row2.push({ text: '-10', callback_data: `qty_dec_10_${telegramUserId}` });
        } else {
            row2.push({ text: '-10 X', callback_data: 'qty_disabled' });
        }

        if (actualQuantity > minOrder + 49) {
            row2.push({ text: '-50', callback_data: `qty_dec_50_${telegramUserId}` });
        } else {
            row2.push({ text: '-50 X', callback_data: 'qty_disabled' });
        }
        if (actualQuantity + 10 <= stok_int) {
            row2.push({ text: '+10', callback_data: `qty_inc_10_${telegramUserId}` });
        } else {
            row2.push({ text: '+10 X', callback_data: 'qty_disabled' });
        }

        if (actualQuantity + 50 <= stok_int) {
            row2.push({ text: '+50', callback_data: `qty_inc_50_${telegramUserId}` });
        } else {
            row2.push({ text: '+50 X', callback_data: 'qty_disabled' });
        }

        inlineKeyboard.push(row2);
        const paymentRow = [
            {
                text: 'Bayar dengan Saldo',
                callback_data: `pay_bal_${telegramUserId}`
            },
            {
                text: 'Bayar dengan QRIS',
                callback_data: `pay_qris_${telegramUserId}`
            }
        ];
        inlineKeyboard.push(paymentRow);
        const backRow = [
            {
                text: 'Kembali',
                callback_data: `back_to_variants_${telegramUserId}`
            }
        ];
        inlineKeyboard.push(backRow);
        if (editMode && ctx.callbackQuery?.message) {
            logger.dev(' [Bot] Editing message with variant confirmation');
            try {
                await ctx.editMessageText(message, {
                    parse_mode: 'HTML',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                });
                logger.dev('[Bot] Successfully edited message with variant confirmation');
            } catch (editError) {
                logger.error(' [Bot] Failed to edit message, sending new one:', editError);
                await ctx.reply(message, {
                    parse_mode: 'HTML',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                });
            }
        } else {
            logger.dev('[Bot] Sending new message with variant confirmation');
            await ctx.reply(message, {
                parse_mode: 'HTML',
                reply_markup: {
                    inline_keyboard: inlineKeyboard
                }
            });
        }
    } catch (error) {
        logger.error('Error in showVariantConfirmation:', error);
        ctx.reply(' Gagal menampilkan konfirmasi pesanan.');
    }
}
