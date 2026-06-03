import { Context } from 'telegraf'
import { TelegramBotManager } from '..'
import {
    handleAdminOrders as handleAdminOrdersDomain,
    handleAdminOrdersEdit as handleAdminOrdersEditDomain,
    handleAdminProductDetail as handleAdminProductDetailDomain,
    handleAdminProducts as handleAdminProductsDomain,
    handleAdminProductsEdit as handleAdminProductsEditDomain,
    handleAdminAddStock as handleAdminAddStockDomain,
    handleAdminStockInput as handleAdminStockInputDomain,
    handleAdminTakeStock as handleAdminTakeStockDomain,
    handleAdminTakeStockById as handleAdminTakeStockByIdDomain,
    handleAdminTakeStockConfirm as handleAdminTakeStockConfirmDomain,
    handleAdminVariantStock as handleAdminVariantStockDomain,
    handleAdminViewStock as handleAdminViewStockDomain,
    handleAdminAnalytics as handleAdminAnalyticsDomain,
    handleAdminAnalyticsEdit as handleAdminAnalyticsEditDomain,
    handleAdminBroadcast as handleAdminBroadcastDomain,
    handleAdminBroadcastEdit as handleAdminBroadcastEditDomain,
    handleAdminCustomers as handleAdminCustomersDomain,
    handleAdminCustomersEdit as handleAdminCustomersEditDomain,
    handleAdminTransactions as handleAdminTransactionsDomain,
    handleAdminTransactionsEdit as handleAdminTransactionsEditDomain,
    handleAdminCodeCommand as handleAdminCodeCommandDomain,
    handleAdminCommand as handleAdminCommandDomain,
    showAdminMenu as showAdminMenuDomain,
    showAdminMenuEdit as showAdminMenuEditDomain
} from './admin'

export class AdminHandler {
    static async showAdminMenu(ctx: Context, manager: TelegramBotManager) {
        return showAdminMenuDomain(ctx, manager)
    }
    static async showAdminMenuEdit(ctx: Context) {
        return showAdminMenuEditDomain(ctx)
    }
    static async handleAdminCommand(ctx: Context, manager: TelegramBotManager) {
        return handleAdminCommandDomain(ctx, manager)
    }
    static async handleAdminCodeCommand(ctx: Context, manager: TelegramBotManager) {
        return handleAdminCodeCommandDomain(ctx, manager)
    }
    static async handleAdminOrders(ctx: Context, manager: TelegramBotManager) {
        return handleAdminOrdersDomain(ctx, manager)
    }
    static async handleAdminOrdersEdit(ctx: Context, manager: TelegramBotManager) {
        return handleAdminOrdersEditDomain(ctx, manager)
    }
    static async handleAdminProducts(ctx: Context, manager: TelegramBotManager) {
        return handleAdminProductsDomain(ctx, manager)
    }
    static async handleAdminProductsEdit(ctx: Context, manager: TelegramBotManager, page: number = 1) {
        return handleAdminProductsEditDomain(ctx, manager, page)
    }
    static async handleAdminProductDetail(ctx: Context, manager: TelegramBotManager, productId: string, variantPage: number = 1) {
        return handleAdminProductDetailDomain(ctx, manager, productId, variantPage)
    }
    static async handleAdminVariantStock(ctx: Context, manager: TelegramBotManager, variantId: string) {
        return handleAdminVariantStockDomain(ctx, manager, variantId)
    }
    static async handleAdminViewStock(ctx: Context, manager: TelegramBotManager, variantId: string, page: number = 1) {
        return handleAdminViewStockDomain(ctx, manager, variantId, page)
    }
    static async handleAdminAddStock(ctx: Context, manager: TelegramBotManager, variantId: string) {
        return handleAdminAddStockDomain(ctx, manager, variantId)
    }
    static async handleAdminTakeStock(ctx: Context, manager: TelegramBotManager, variantId: string) {
        return handleAdminTakeStockDomain(ctx, manager, variantId)
    }
    static async handleAdminTakeStockConfirm(ctx: Context, manager: TelegramBotManager, accountId: string) {
        return handleAdminTakeStockConfirmDomain(ctx, manager, accountId)
    }
    static async handleAdminTakeStockById(ctx: Context, manager: TelegramBotManager, accountId: string) {
        return handleAdminTakeStockByIdDomain(ctx, manager, accountId)
    }
    static async handleAdminStockInput(ctx: Context, manager: TelegramBotManager, text: string) {
        return handleAdminStockInputDomain(ctx, manager, text)
    }



    static async handleAdminCustomers(ctx: Context, manager: TelegramBotManager) {
        return handleAdminCustomersDomain(ctx, manager)
    }
    static async handleAdminCustomersEdit(ctx: Context, manager: TelegramBotManager) {
        return handleAdminCustomersEditDomain(ctx, manager)
    }
    static async handleAdminTransactions(ctx: Context, manager: TelegramBotManager) {
        return handleAdminTransactionsDomain(ctx, manager)
    }
    static async handleAdminTransactionsEdit(ctx: Context, manager: TelegramBotManager) {
        return handleAdminTransactionsEditDomain(ctx, manager)
    }
    static async handleAdminAnalytics(ctx: Context, manager: TelegramBotManager) {
        return handleAdminAnalyticsDomain(ctx, manager)
    }
    static async handleAdminAnalyticsEdit(ctx: Context, manager: TelegramBotManager) {
        return handleAdminAnalyticsEditDomain(ctx, manager)
    }
    static async handleAdminBroadcast(ctx: Context, manager: TelegramBotManager) {
        return handleAdminBroadcastDomain(ctx, manager)
    }
    static async handleAdminBroadcastEdit(ctx: Context, manager: TelegramBotManager) {
        return handleAdminBroadcastEditDomain(ctx, manager)
    }
}