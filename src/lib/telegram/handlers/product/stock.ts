import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbProduct } from '../../types'
import { ProductDomainHandler } from './core'

export async function handleStockUpdate(ctx: Context, productId: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleStockUpdate(ctx, productId, manager)
}

export async function showProductStockWithVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager) {
    return ProductDomainHandler.showProductStockWithVariants(ctx, product, manager)
}

export async function handleStockQuantityManagement(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainHandler.handleStockQuantityManagement(ctx, manager)
}

export async function handleStockUpdateInput(ctx: Context, input: string, manager: TelegramBotManager) {
    return ProductDomainHandler.handleStockUpdateInput(ctx, input, manager)
}
