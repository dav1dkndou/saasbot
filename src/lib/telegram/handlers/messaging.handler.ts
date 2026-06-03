import { Context } from 'telegraf';
import { TelegramBotManager } from '..';
import type { PaymentResponseData, PlanFeatures } from '../types';
import {
  STOK_PER_PAGE as STOK_PER_PAGE_DOMAIN,
  buildPaymentKeyboard as buildPaymentKeyboardDomain,
  getOrderStatusEmoji as getOrderStatusEmojiDomain,
  handleBroadcastMessage as handleBroadcastMessageDomain,
  handleCaraOrder as handleCaraOrderDomain,
  handleContactAdmin as handleContactAdminDomain,
  handleStokCommand as handleStokCommandDomain,
  handleTextMessage as handleTextMessageDomain,
  resetPendingInteractionState as resetPendingInteractionStateDomain,
  sendOrEditMessage as sendOrEditMessageDomain,
  sendQRCode as sendQRCodeDomain,
  showMainMenu as showMainMenuDomain,
  startAutomaticPolling as startAutomaticPollingDomain,
  storePaymentMessageContext as storePaymentMessageContextDomain,
  validateActivationCode as validateActivationCodeDomain,
  validateAdminCode as validateAdminCodeDomain
} from './messaging';

export class MessagingHandler {
  private static buildPaymentKeyboard(userId: number, cancelText: string = ' Batal Pembelian') {
    return buildPaymentKeyboardDomain(userId, cancelText);
  }

  private static storePaymentMessageContext(
    manager: TelegramBotManager,
    telegramUserId: number,
    messageId: number,
    chatId?: number
  ) {
    return storePaymentMessageContextDomain(manager, telegramUserId, messageId, chatId);
  }

  private static resetPendingInteractionState(manager: TelegramBotManager, userId: number) {
    return resetPendingInteractionStateDomain(manager, userId);
  }

  private static startAutomaticPolling(invoice: string | undefined, userId: number, manager: TelegramBotManager) {
    return startAutomaticPollingDomain(invoice, userId, manager);
  }

  static async handleBroadcastMessage(ctx: Context, message: string, manager: TelegramBotManager, photoFileId?: string) {
    return handleBroadcastMessageDomain(ctx, message, manager, photoFileId);
  }

  static async showMainMenu(ctx: Context, manager: TelegramBotManager) {
    return showMainMenuDomain(ctx, manager);
  }

  static readonly STOK_PER_PAGE = STOK_PER_PAGE_DOMAIN;

  static async handleStokCommand(ctx: Context, manager: TelegramBotManager, page: number = 1) {
    return handleStokCommandDomain(ctx, manager, page);
  }

  static async validateActivationCode(
    code: string,
    telegramId: number,
    telegramUsername: string | null = null,
    manager: TelegramBotManager
  ): Promise<{
    success: boolean;
    admin_name?: string;
    features?: PlanFeatures;
    error?: string;
  }> {
    return validateActivationCodeDomain(code, telegramId, telegramUsername, manager);
  }

  static async validateAdminCode(code: string, telegramId: number, manager: TelegramBotManager): Promise<boolean> {
    return validateAdminCodeDomain(code, telegramId, manager);
  }

  static async sendOrEditMessage(ctx: Context, text: string, extra?: Record<string, unknown>) {
    return sendOrEditMessageDomain(ctx, text, extra);
  }

  static getOrderStatusEmoji(status: string): string {
    return getOrderStatusEmojiDomain(status);
  }

  static async sendQRCode(ctx: Context, data: PaymentResponseData, totalAmount: number, loadingMessage: { message_id: number } | null = null, manager: TelegramBotManager) {
    return sendQRCodeDomain(ctx, data, totalAmount, loadingMessage, manager);
  }

  static async handleCaraOrder(ctx: Context) {
    return handleCaraOrderDomain(ctx);
  }

  static async handleContactAdmin(ctx: Context) {
    return handleContactAdminDomain(ctx);
  }

  static async handleTextMessage(ctx: Context, manager: TelegramBotManager) {
    return handleTextMessageDomain(ctx, manager, {
      handleBroadcastMessage: this.handleBroadcastMessage.bind(this),
      showMainMenu: this.showMainMenu.bind(this),
      handleCaraOrder: this.handleCaraOrder.bind(this),
      handleContactAdmin: this.handleContactAdmin.bind(this),
      resetPendingInteractionState: this.resetPendingInteractionState.bind(this)
    });
  }
}
