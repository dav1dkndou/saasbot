import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbProduct, DbVariant } from '../../types'
import { ProductDomainCatalog } from './core-catalog'
import { ProductDomainListing } from './core-listing'
import { ProductDomainActions } from './core-actions'

export class ProductDomainHandler {
  static async handleProductCatalog(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainCatalog.handleProductCatalog(ctx, manager)
  }

  static async getProductStockInfo(product: DbProduct): Promise<{ display: string; isAvailable: boolean; total: number }> {
    return ProductDomainCatalog.getProductStockInfo(product)
  }

  static async getVariantAggregateStock(productId: string): Promise<{ hasVariants: boolean; total: number }> {
    return ProductDomainCatalog.getVariantAggregateStock(productId)
  }

  static async handleProductCategories(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainListing.handleProductCategories(ctx, manager)
  }

  static async handleProductCategoriesEdit(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainListing.handleProductCategoriesEdit(ctx, manager)
  }

  static async handleProductsByCategoryEdit(ctx: Context, category: string, page: number = 1, manager: TelegramBotManager) {
    return ProductDomainListing.handleProductsByCategoryEdit(ctx, category, page, manager)
  }

  static async handleProductsByCategory(ctx: Context, category: string, manager: TelegramBotManager) {
    return ProductDomainListing.handleProductsByCategory(ctx, category, manager)
  }

  static async handleAllProducts(ctx: Context, isFromCallback: boolean = false, page: number = 1, manager: TelegramBotManager) {
    return ProductDomainListing.handleAllProducts(ctx, isFromCallback, page, manager)
  }

  static async handleNumberSelection(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleNumberSelection(ctx, nomor, manager)
  }

  static async handleProductSelectionForVariant(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleProductSelectionForVariant(ctx, nomor, manager)
  }

  static async showProductVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager, editMode: boolean = false, currentPage: number = 1) {
    return ProductDomainActions.showProductVariants(ctx, product, manager, editMode, currentPage)
  }

  static async handleStockUpdate(ctx: Context, productId: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleStockUpdate(ctx, productId, manager)
  }

  static async showProductStockWithVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager) {
    return ProductDomainActions.showProductStockWithVariants(ctx, product, manager)
  }

  static async handleVariantSelectionForAccounts(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleVariantSelectionForAccounts(ctx, nomor, manager)
  }

  static async handleProductDetail(ctx: Context, productName: string, isFromCallback: boolean = false, manager: TelegramBotManager) {
    return ProductDomainActions.handleProductDetail(ctx, productName, isFromCallback, manager)
  }

  static async isProductAvailable(product: DbProduct): Promise<boolean> {
    return ProductDomainActions.isProductAvailable(product)
  }

  static async findProductInBotStores(
    productName: string,
    botToken: string
  ): Promise<{
    success: boolean;
    product?: DbProduct;
    error?: string;
    duplicateCount?: number;
  }> {
    return ProductDomainActions.findProductInBotStores(productName, botToken)
  }

  static async handleStockQuantityManagement(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainActions.handleStockQuantityManagement(ctx, manager)
  }

  static async showProductDetailWithQuantity(ctx: Context, product: DbProduct, variant: DbVariant | null, quantity: number) {
    return ProductDomainActions.showProductDetailWithQuantity(ctx, product, variant, quantity)
  }

  static async handlePopularProducts(ctx: Context, manager: TelegramBotManager) {
    return ProductDomainActions.handlePopularProducts(ctx, manager)
  }

  static async handleProductSelection(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleProductSelection(ctx, buttonText, manager)
  }

  static async handleProductInfo(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleProductInfo(ctx, buttonText, manager)
  }

  static async showProductInfo(ctx: Context, productId: string, manager: TelegramBotManager) {
    return ProductDomainActions.showProductInfo(ctx, productId, manager)
  }

  static async handleStockUpdateInput(ctx: Context, input: string, manager: TelegramBotManager) {
    return ProductDomainActions.handleStockUpdateInput(ctx, input, manager)
  }
}
