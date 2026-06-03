import { Context } from 'telegraf'
import { TelegramBotManager } from '..'
import type { DbProduct, DbVariant, PaymentResponseData, VariantSelectionContext } from '../types'
import { handleCallbackQueryRoute } from './callback/router'
import {
    pollForQRCodeAggressive as pollForQRCodeAggressiveDomain,
    pollForQRCode as pollForQRCodeDomain,
    startAutomaticPaymentPolling as startAutomaticPaymentPollingDomain,
    stopAutomaticPaymentPolling as stopAutomaticPaymentPollingDomain,
    checkDirectPaymentStatus as checkDirectPaymentStatusDomain,
    handlePaymentCallback as handlePaymentCallbackDomain,
    handleCheckPaymentStatusCallback as handleCheckPaymentStatusCallbackDomain,
    handleResendQRCallback as handleResendQRCallbackDomain,
    handleResendQR as handleResendQRDomain,
    sendQRCode as sendQRCodeDomain,
    handleBalancePayment as handleBalancePaymentDomain,
    handleQRISPayment as handleQRISPaymentDomain,
    handleQRISPaymentWithEdit as handleQRISPaymentWithEditDomain
} from './callback/payment'
import {
    handleQuantityAdjustment as handleQuantityAdjustmentDomain,
    handleQuantityAdjustmentCallback as handleQuantityAdjustmentCallbackDomain,
    handleBackToVariants as handleBackToVariantsDomain,
    handleCancelOrderCallback as handleCancelOrderCallbackDomain,
    showVariantConfirmation as showVariantConfirmationDomain
} from './callback/cart-order'
import {
    handleVariantSelection as handleVariantSelectionDomain,
    handleVariantCallbackSelection as handleVariantCallbackSelectionDomain,
    handleRefreshVariants as handleRefreshVariantsDomain,
    handleRefreshVariantsAdmin as handleRefreshVariantsAdminDomain,
    updateCustomerVariantsMessage as updateCustomerVariantsMessageDomain,
    updateVariantsMessage as updateVariantsMessageDomain,
    handleCustomerVariantPagination as handleCustomerVariantPaginationDomain,
    handleVariantPagination as handleVariantPaginationDomain,
    handleShowAllVariants as handleShowAllVariantsDomain,
    handleAddVariantFromStock as handleAddVariantFromStockDomain,
    handleVariantSelectionFromInline as handleVariantSelectionFromInlineDomain
} from './callback/variants'
import {
    startVariantCreationFlow as startVariantCreationFlowDomain,
    handleVariantDataInput as handleVariantDataInputDomain,
    handleCreateVariant as handleCreateVariantDomain,
    handleRetryVariantInput as handleRetryVariantInputDomain
} from './callback/variant-creation'
import {
    handleVariantNumberSelection as handleVariantNumberSelectionDomain,
    handleVariantSelectionForAccounts as handleVariantSelectionForAccountsDomain,
    handleVariantSelectionFromList as handleVariantSelectionFromListDomain,
    handleUploadAccountsToVariant as handleUploadAccountsToVariantDomain,
    handleVariantManagement as handleVariantManagementDomain
} from './callback/variant-extra'
import {
    handleMenuCallback as handleMenuCallbackDomain,
    handleBackToProduct as handleBackToProductDomain
} from './callback/menu'

export class CallbackHandler {
    static async pollForQRCodeAggressive(invoice: string, _manager: TelegramBotManager, gateway: 'sakurupiah' | 'sekalipay' = 'sakurupiah'): Promise<PaymentResponseData | null> {
        return pollForQRCodeAggressiveDomain(invoice, _manager, gateway)
    }

    static async pollForQRCode(invoice: string, maxAttempts: number = 8, baseIntervalMs: number = 3000, gateway: 'sakurupiah' | 'sekalipay' = 'sakurupiah'): Promise<PaymentResponseData | null> {
        return pollForQRCodeDomain(invoice, maxAttempts, baseIntervalMs, gateway)
    }

    static async handleCallbackQuery(ctx: Context, manager: TelegramBotManager) {
        await handleCallbackQueryRoute(ctx, manager, {
            handleQuantityAdjustmentCallback: this.handleQuantityAdjustmentCallback.bind(this),
            handlePaymentCallback: this.handlePaymentCallback.bind(this),
            handleBackToVariants: this.handleBackToVariants.bind(this),
            handleCheckPaymentStatusCallback: this.handleCheckPaymentStatusCallback.bind(this),
            handleResendQRCallback: this.handleResendQRCallback.bind(this),
            handleCancelOrderCallback: this.handleCancelOrderCallback.bind(this),
            handleVariantPagination: this.handleVariantPagination.bind(this),
            handleCustomerVariantPagination: this.handleCustomerVariantPagination.bind(this),
            handleVariantCallbackSelection: this.handleVariantCallbackSelection.bind(this),
            handleRefreshVariantsAdmin: this.handleRefreshVariantsAdmin.bind(this),
            handleRefreshVariants: this.handleRefreshVariants.bind(this),
            handleVariantSelection: this.handleVariantSelection.bind(this),
            handleShowAllVariants: this.handleShowAllVariants.bind(this),
            handleAddVariantFromStock: this.handleAddVariantFromStock.bind(this),
            handleVariantSelectionFromInline: this.handleVariantSelectionFromInline.bind(this),
            handleUploadAccountsToVariant: this.handleUploadAccountsToVariant.bind(this)
        })
    }

    static startAutomaticPaymentPolling(invoice: string, telegramUserId: number, manager: TelegramBotManager) {
        return startAutomaticPaymentPollingDomain(invoice, telegramUserId, manager)
    }

    static async checkDirectPaymentStatus(invoice: string, telegramUserId: number, manager: TelegramBotManager) {
        return checkDirectPaymentStatusDomain(invoice, telegramUserId, manager)
    }

    static stopAutomaticPaymentPolling(invoice: string, manager: TelegramBotManager) {
        return stopAutomaticPaymentPollingDomain(invoice, manager)
    }

    static async handleVariantSelection(ctx: Context, callbackData: string, manager: TelegramBotManager) {
        return handleVariantSelectionDomain(ctx, callbackData, manager)
    }

    static async handleMenuCallback(ctx: Context, callbackData: string, manager: TelegramBotManager) {
        return handleMenuCallbackDomain(ctx, callbackData, manager)
    }

    static async handleQuantityAdjustment(ctx: Context, action: 'increase' | 'decrease', manager: TelegramBotManager) {
        return handleQuantityAdjustmentDomain(ctx, action, manager)
    }

    static async handleQuantityAdjustmentCallback(ctx: Context, userId: string, action: 'increase' | 'decrease', amount: number = 1, manager: TelegramBotManager) {
        return handleQuantityAdjustmentCallbackDomain(ctx, userId, action, amount, manager)
    }

    static async handlePaymentCallback(ctx: Context, userId: string, paymentMethod: 'balance' | 'qris', manager: TelegramBotManager) {
        return handlePaymentCallbackDomain(ctx, userId, paymentMethod, manager)
    }

    static async handleBackToVariants(ctx: Context, userId: string, manager: TelegramBotManager) {
        return handleBackToVariantsDomain(ctx, userId, manager)
    }

    static async handleVariantNumberSelection(ctx: Context, nomor: string, variantMap: VariantSelectionContext, manager: TelegramBotManager) {
        return handleVariantNumberSelectionDomain(ctx, nomor, variantMap, manager)
    }

    static async handleVariantCallbackSelection(ctx: Context, nomor: string, manager: TelegramBotManager) {
        return handleVariantCallbackSelectionDomain(ctx, nomor, manager)
    }

    static async handleVariantSelectionForAccounts(ctx: Context, nomor: string, manager: TelegramBotManager) {
        return handleVariantSelectionForAccountsDomain(ctx, nomor, manager)
    }

    static async handleVariantSelectionFromList(ctx: Context, text: string, manager: TelegramBotManager) {
        return handleVariantSelectionFromListDomain(ctx, text, manager)
    }

    static async startVariantCreationFlow(ctx: Context, product: DbProduct, manager: TelegramBotManager) {
        return startVariantCreationFlowDomain(ctx, product, manager)
    }

    static async handleVariantDataInput(ctx: Context, text: string, manager: TelegramBotManager) {
        return handleVariantDataInputDomain(ctx, text, manager)
    }

    static async handleCreateVariant(ctx: Context, manager: TelegramBotManager) {
        return handleCreateVariantDomain(ctx, manager)
    }

    static async handleRetryVariantInput(ctx: Context, manager: TelegramBotManager) {
        return handleRetryVariantInputDomain(ctx, manager)
    }

    static async handleCheckPaymentStatusCallback(ctx: Context, userId: string, manager: TelegramBotManager) {
        return handleCheckPaymentStatusCallbackDomain(ctx, userId, manager)
    }

    static async handleResendQRCallback(ctx: Context, manager: TelegramBotManager) {
        return handleResendQRCallbackDomain(ctx, manager)
    }

    static async handleCancelOrderCallback(ctx: Context, manager: TelegramBotManager) {
        return handleCancelOrderCallbackDomain(ctx, manager)
    }

    static async handleRefreshVariants(ctx: Context, productId: string, manager: TelegramBotManager) {
        return handleRefreshVariantsDomain(ctx, productId, manager)
    }

    static async handleRefreshVariantsAdmin(ctx: Context, productId: string, manager: TelegramBotManager) {
        return handleRefreshVariantsAdminDomain(ctx, productId, manager)
    }

    static async updateCustomerVariantsMessage(ctx: Context, product: DbProduct, variants: DbVariant[], currentPage: number = 1, manager: TelegramBotManager) {
        return updateCustomerVariantsMessageDomain(ctx, product, variants, currentPage, manager)
    }

    static async updateVariantsMessage(ctx: Context, product: DbProduct, variants: DbVariant[], currentPage: number = 1, manager: TelegramBotManager) {
        return updateVariantsMessageDomain(ctx, product, variants, currentPage, manager)
    }

    static async handleCustomerVariantPagination(ctx: Context, productId: string, pageNumber: number, manager: TelegramBotManager) {
        return handleCustomerVariantPaginationDomain(ctx, productId, pageNumber, manager)
    }

    static async handleVariantManagement(ctx: Context, manager: TelegramBotManager) {
        return handleVariantManagementDomain(ctx, manager)
    }

    static async handleResendQR(ctx: Context, manager: TelegramBotManager) {
        return handleResendQRDomain(ctx, manager)
    }

    static async sendQRCode(ctx: Context, data: PaymentResponseData, totalAmount: number, manager: TelegramBotManager, loadingMessage: { message_id: number } | null = null) {
        return sendQRCodeDomain(ctx, data, totalAmount, manager, loadingMessage)
    }

    static async handleVariantPagination(ctx: Context, productId: string, pageNumber: number, manager: TelegramBotManager) {
        return handleVariantPaginationDomain(ctx, productId, pageNumber, manager)
    }

    static async handleShowAllVariants(ctx: Context, manager: TelegramBotManager) {
        return handleShowAllVariantsDomain(ctx, manager)
    }

    static async handleVariantSelectionFromInline(ctx: Context, variantNumber: string, productId: string, manager: TelegramBotManager) {
        return handleVariantSelectionFromInlineDomain(ctx, variantNumber, productId, manager)
    }

    static async handleUploadAccountsToVariant(ctx: Context, variantId: string, manager: TelegramBotManager) {
        return handleUploadAccountsToVariantDomain(ctx, variantId, manager)
    }

    static async showVariantConfirmation(ctx: Context, product: DbProduct, variant: DbVariant, quantity: number, manager: TelegramBotManager, editMode: boolean = false) {
        return showVariantConfirmationDomain(ctx, product, variant, quantity, manager, editMode)
    }

    static async handleAddVariantFromStock(ctx: Context, manager: TelegramBotManager) {
        return handleAddVariantFromStockDomain(ctx, manager)
    }

    static async handleBackToProduct(ctx: Context, manager: TelegramBotManager) {
        return handleBackToProductDomain(ctx, manager)
    }

    static async handleBalancePayment(ctx: Context, manager: TelegramBotManager) {
        return handleBalancePaymentDomain(ctx, manager)
    }

    static async handleQRISPayment(ctx: Context, manager: TelegramBotManager) {
        return handleQRISPaymentDomain(ctx, manager)
    }

    static async handleQRISPaymentWithEdit(ctx: Context, manager: TelegramBotManager) {
        return handleQRISPaymentWithEditDomain(ctx, manager)
    }
}
