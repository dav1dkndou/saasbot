import { Context } from 'telegraf'
import { TelegramBotManager } from '..'
import type { DbProduct, DbVariant } from '../types'
import {
  checkCustomerBalance as checkCustomerBalanceDomain,
  handleBalance as handleBalanceDomain,
  handleBalanceHistory as handleBalanceHistoryDomain,
  handleInputManualTopup as handleInputManualTopupDomain,
  handleManualTopupInput as handleManualTopupInputDomain,
  handleProfile as handleProfileDomain,
  handleSaldoMenu as handleSaldoMenuDomain,
  handleTopUpAmount as handleTopUpAmountDomain,
  handleTopUpSaldo as handleTopUpSaldoDomain,
  processBalancePayment as processBalancePaymentDomain,
  processTopupAmount as processTopupAmountDomain,
  saveCustomerData as saveCustomerDataDomain,
  trackCustomerInteraction as trackCustomerInteractionDomain,
  trackUsage as trackUsageDomain,
  updateCustomerBalance as updateCustomerBalanceDomain,
  updateCustomerStats as updateCustomerStatsDomain
} from './user'

export class UserHandler {
  static async saveCustomerData(ctx: Context, manager: TelegramBotManager) {
    return saveCustomerDataDomain(ctx, manager)
  }

  static async trackCustomerInteraction(telegramId: number, botId: string) {
    return trackCustomerInteractionDomain(telegramId, botId)
  }

  static async trackUsage(
    ctx: Context,
    usageType: 'message_sent' | 'message_received' | 'api_call' | 'webhook_call' | 'order_processed' | 'product_delivered',
    metadata: Record<string, unknown> = {},
    manager: TelegramBotManager
  ) {
    return trackUsageDomain(ctx, usageType, metadata, manager)
  }

  static async handleProfile(ctx: Context) {
    return handleProfileDomain(ctx)
  }

  static async handleSaldoMenu(ctx: Context, manager: TelegramBotManager) {
    return handleSaldoMenuDomain(ctx, manager)
  }

  static async handleTopUpSaldo(ctx: Context, manager: TelegramBotManager) {
    return handleTopUpSaldoDomain(ctx, manager)
  }

  static async handleInputManualTopup(ctx: Context, manager: TelegramBotManager) {
    return handleInputManualTopupDomain(ctx, manager)
  }

  static async handleManualTopupInput(ctx: Context, inputText: string, manager: TelegramBotManager) {
    return handleManualTopupInputDomain(ctx, inputText, manager)
  }

  static async handleTopUpAmount(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return handleTopUpAmountDomain(ctx, buttonText, manager)
  }

  static async processTopupAmount(ctx: Context, amount: number, isFromCallback: boolean = false, manager: TelegramBotManager) {
    return processTopupAmountDomain(ctx, amount, isFromCallback, manager)
  }

  static async checkCustomerBalance(
    telegramUserId: number,
    manager: TelegramBotManager
  ): Promise<{
    success: boolean
    balance: number
    total_spent: number
    customer_id: string | null
    error?: string
  }> {
    return checkCustomerBalanceDomain(telegramUserId, manager)
  }

  static async updateCustomerBalance(
    telegramUserId: number,
    amount: number,
    type: 'credit' | 'debit' | 'purchase' | 'refund',
    description: string,
    referenceType?: string,
    referenceId?: string,
    orderId?: string
  ): Promise<{
    success: boolean
    new_balance: number
    transaction_id: string | null
    error_message?: string
  }> {
    return updateCustomerBalanceDomain(telegramUserId, amount, type, description, referenceType, referenceId, orderId)
  }

  static async handleBalance(ctx: Context, manager: TelegramBotManager) {
    return handleBalanceDomain(ctx, manager)
  }

  static async processBalancePayment(
    telegramUserId: number,
    product: DbProduct,
    variant: DbVariant | null,
    quantity: number,
    total: number,
    manager: TelegramBotManager,
    reservedAccountIds?: string[]
  ): Promise<{
    success: boolean
    balance_before?: number
    balance_after?: number
    error?: string
    limit_exceeded?: boolean
    upgrade_required?: boolean
  }> {
    return processBalancePaymentDomain(telegramUserId, product, variant, quantity, total, manager, reservedAccountIds)
  }

  static async updateCustomerStats(telegramId: number, manager: TelegramBotManager) {
    return updateCustomerStatsDomain(telegramId, manager)
  }

  static async handleBalanceHistory(ctx: Context, manager: TelegramBotManager) {
    return handleBalanceHistoryDomain(ctx, manager)
  }
}
