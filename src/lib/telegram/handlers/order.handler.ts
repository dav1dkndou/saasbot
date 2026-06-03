import { Context } from 'telegraf'
import { TelegramBotManager } from '..'
import type { DbOrder } from '../types'
import {
  executePurchase as executePurchaseDomain,
  handleCheckPaymentStatusFromKeyboard as handleCheckPaymentStatusFromKeyboardDomain,
  handleMyOrders as handleMyOrdersDomain,
  handleOrderDetail as handleOrderDetailDomain,
  handlePurchaseConfirmation as handlePurchaseConfirmationDomain,
  handleStartOrder as handleStartOrderDomain,
  showOrderDetailInline as showOrderDetailInlineDomain
} from './order'

export class OrderHandler {
  static async handleStartOrder(ctx: Context, manager: TelegramBotManager) {
    return handleStartOrderDomain(ctx, manager)
  }

  static async handleMyOrders(ctx: Context, manager: TelegramBotManager) {
    return handleMyOrdersDomain(ctx, manager)
  }

  static async showOrderDetailInline(ctx: Context, order: DbOrder) {
    return showOrderDetailInlineDomain(ctx, order)
  }

  static async handleOrderDetail(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return handleOrderDetailDomain(ctx, buttonText, manager)
  }

  static async handlePurchaseConfirmation(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return handlePurchaseConfirmationDomain(ctx, buttonText, manager)
  }

  static async executePurchase(ctx: Context, productId: string, manager: TelegramBotManager) {
    return executePurchaseDomain(ctx, productId, manager)
  }

  static async handleCheckPaymentStatusFromKeyboard(ctx: Context, manager: TelegramBotManager) {
    return handleCheckPaymentStatusFromKeyboardDomain(ctx, manager)
  }
}
