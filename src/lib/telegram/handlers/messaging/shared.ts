import { Context } from 'telegraf';
import { TelegramBotManager } from '../..';
import { CallbackHandler } from '../callback.handler';

export function buildPaymentKeyboard(userId: number, cancelText: string = ' Batal Pembelian') {
    return [[
        { text: 'Refresh Status', callback_data: `check_status_${userId}` },
        { text: cancelText, callback_data: `cancel_order_${userId}` }
    ]];
}

export function storePaymentMessageContext(
    manager: TelegramBotManager,
    telegramUserId: number,
    messageId: number,
    chatId?: number
) {
    if (!telegramUserId || !messageId || !chatId) {
        return;
    }

    manager.paymentMessageContext.set(telegramUserId, {
        messageId,
        chatId
    });
}

export function resetPendingInteractionState(manager: TelegramBotManager, userId: number) {
    manager.pendingOrders.delete(userId);
    manager.pendingPayments.delete(userId);
    manager.productMappings.delete(userId);
    manager.variantMappings.delete(`${userId}_variants`);
    manager.pendingVariantActions?.delete(userId);
    manager.pendingVariantData?.delete(userId);
    manager.pendingStockUpdates.delete(userId);
}

export function startAutomaticPolling(invoice: string | undefined, userId: number, manager: TelegramBotManager) {
    if (!invoice) {
        return;
    }

    CallbackHandler.startAutomaticPaymentPolling(invoice, userId, manager);
}

export async function sendOrEditMessage(ctx: Context, text: string, extra?: Record<string, unknown>) {
    try {
        if (ctx.callbackQuery) {
            await ctx.editMessageText(text, extra);
        } else {
            await ctx.reply(text, extra);
        }
    } catch (_error) {
        await ctx.reply(text, extra);
    }
}

export function getOrderStatusEmoji(status: string): string {
    switch (status.toLowerCase()) {
        case 'pending':
            return '';
        case 'processing':
            return '';
        case 'confirmed':
            return '';
        case 'shipped':
            return '';
        case 'delivered':
            return '';
        case 'cancelled':
            return '';
        default:
            return '';
    }
}
