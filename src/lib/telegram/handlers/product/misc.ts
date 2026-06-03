import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { ProductDomainHandler } from './core'

export async function handlePopularProducts(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainHandler.handlePopularProducts(ctx, manager)
}

export async function handleProductSelection(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductSelection(ctx, buttonText, manager)
}

export async function handleProductInfo(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductInfo(ctx, buttonText, manager)
}

export async function showProductInfo(ctx: Context, productId: string, manager: TelegramBotManager) {
    return ProductDomainHandler.showProductInfo(ctx, productId, manager)
}
