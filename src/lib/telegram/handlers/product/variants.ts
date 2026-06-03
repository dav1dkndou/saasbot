import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbProduct, DbVariant } from '../../types'
import { ProductDomainHandler } from './core'

export async function handleNumberSelection(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleNumberSelection(ctx, nomor, manager)
}

export async function handleProductSelectionForVariant(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductSelectionForVariant(ctx, nomor, manager)
}

export async function showProductVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager, editMode: boolean = false, currentPage: number = 1) {
    return ProductDomainHandler.showProductVariants(ctx, product, manager, editMode, currentPage)
}

export async function handleVariantSelectionForAccounts(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleVariantSelectionForAccounts(ctx, nomor, manager)
}

export async function handleProductDetail(ctx: Context, productName: string, isFromCallback: boolean = false, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductDetail(ctx, productName, isFromCallback, manager)
}

export async function isProductAvailable(product: DbProduct): Promise<boolean> {
    return ProductDomainHandler.isProductAvailable(product)
}

export async function findProductInBotStores(
    productName: string,
    botToken: string
): Promise<{
    success: boolean;
    product?: DbProduct;
    error?: string;
    duplicateCount?: number;
}> {
    return ProductDomainHandler.findProductInBotStores(productName, botToken)
}

export async function showProductDetailWithQuantity(ctx: Context, product: DbProduct, variant: DbVariant | null, quantity: number) {
    return ProductDomainHandler.showProductDetailWithQuantity(ctx, product, variant, quantity)
}
