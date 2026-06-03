import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { ProductDomainHandler } from './core'

export async function handleProductCategories(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductCategories(ctx, manager)
}

export async function handleProductCategoriesEdit(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductCategoriesEdit(ctx, manager)
}

export async function handleProductsByCategoryEdit(ctx: Context, category: string, page: number = 1, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductsByCategoryEdit(ctx, category, page, manager)
}

export async function handleProductsByCategory(ctx: Context, category: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductsByCategory(ctx, category, manager)
}

export async function handleAllProducts(ctx: Context, isFromCallback: boolean = false, page: number = 1, manager: TelegramBotManager) {
    return ProductDomainHandler.handleAllProducts(ctx, isFromCallback, page, manager)
}
