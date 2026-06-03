import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbProduct } from '../../types'
import { ProductDomainHandler } from './core'

export async function handleProductCatalog(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainHandler.handleProductCatalog(ctx, manager)
}

export async function getProductStockInfo(product: DbProduct): Promise<{ display: string; isAvailable: boolean; total: number }> {
    return ProductDomainHandler.getProductStockInfo(product)
}

export async function getVariantAggregateStock(productId: string): Promise<{ hasVariants: boolean; total: number }> {
    return ProductDomainHandler.getVariantAggregateStock(productId)
}
