import { Context } from 'telegraf'
import { TelegramBotManager } from '..'
import type { DbProduct, DbVariant } from '../types'
import {
  findProductInBotStores as findProductInBotStoresDomain,
  getProductStockInfo as getProductStockInfoDomain,
  getVariantAggregateStock as getVariantAggregateStockDomain,
  handleAllProducts as handleAllProductsDomain,
  handleNumberSelection as handleNumberSelectionDomain,
  handlePopularProducts as handlePopularProductsDomain,
  handleProductCatalog as handleProductCatalogDomain,
  handleProductCategories as handleProductCategoriesDomain,
  handleProductCategoriesEdit as handleProductCategoriesEditDomain,
  handleProductDetail as handleProductDetailDomain,
  handleProductInfo as handleProductInfoDomain,
  handleProductSelection as handleProductSelectionDomain,
  handleProductSelectionForVariant as handleProductSelectionForVariantDomain,
  handleProductsByCategory as handleProductsByCategoryDomain,
  handleProductsByCategoryEdit as handleProductsByCategoryEditDomain,
  handleStockQuantityManagement as handleStockQuantityManagementDomain,
  handleStockUpdate as handleStockUpdateDomain,
  handleStockUpdateInput as handleStockUpdateInputDomain,
  handleVariantSelectionForAccounts as handleVariantSelectionForAccountsDomain,
  isProductAvailable as isProductAvailableDomain,
  showProductDetailWithQuantity as showProductDetailWithQuantityDomain,
  showProductInfo as showProductInfoDomain,
  showProductStockWithVariants as showProductStockWithVariantsDomain,
  showProductVariants as showProductVariantsDomain
} from './product'

export class ProductHandler {
  static async handleProductCatalog(ctx: Context, manager: TelegramBotManager) {
    return handleProductCatalogDomain(ctx, manager)
  }

  static async getProductStockInfo(product: DbProduct): Promise<{ display: string; isAvailable: boolean; total: number }> {
    return getProductStockInfoDomain(product)
  }

  static async getVariantAggregateStock(productId: string): Promise<{ hasVariants: boolean; total: number }> {
    return getVariantAggregateStockDomain(productId)
  }

  static async handleProductCategories(ctx: Context, manager: TelegramBotManager) {
    return handleProductCategoriesDomain(ctx, manager)
  }

  static async handleProductCategoriesEdit(ctx: Context, manager: TelegramBotManager) {
    return handleProductCategoriesEditDomain(ctx, manager)
  }

  static async handleProductsByCategoryEdit(ctx: Context, category: string, page: number = 1, manager: TelegramBotManager) {
    return handleProductsByCategoryEditDomain(ctx, category, page, manager)
  }

  static async handleProductsByCategory(ctx: Context, category: string, manager: TelegramBotManager) {
    return handleProductsByCategoryDomain(ctx, category, manager)
  }

  static async handleAllProducts(ctx: Context, isFromCallback: boolean = false, page: number = 1, manager: TelegramBotManager) {
    return handleAllProductsDomain(ctx, isFromCallback, page, manager)
  }

  static async handleNumberSelection(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return handleNumberSelectionDomain(ctx, nomor, manager)
  }

  static async handleProductSelectionForVariant(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return handleProductSelectionForVariantDomain(ctx, nomor, manager)
  }

  static async showProductVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager, editMode: boolean = false, currentPage: number = 1) {
    return showProductVariantsDomain(ctx, product, manager, editMode, currentPage)
  }

  static async handleStockUpdate(ctx: Context, productId: string, manager: TelegramBotManager) {
    return handleStockUpdateDomain(ctx, productId, manager)
  }

  static async showProductStockWithVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager) {
    return showProductStockWithVariantsDomain(ctx, product, manager)
  }

  static async handleVariantSelectionForAccounts(ctx: Context, nomor: string, manager: TelegramBotManager) {
    return handleVariantSelectionForAccountsDomain(ctx, nomor, manager)
  }

  static async handleProductDetail(ctx: Context, productName: string, isFromCallback: boolean = false, manager: TelegramBotManager) {
    return handleProductDetailDomain(ctx, productName, isFromCallback, manager)
  }

  static async isProductAvailable(product: DbProduct): Promise<boolean> {
    return isProductAvailableDomain(product)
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
    return findProductInBotStoresDomain(productName, botToken)
  }

  static async handleStockQuantityManagement(ctx: Context, manager: TelegramBotManager) {
    return handleStockQuantityManagementDomain(ctx, manager)
  }

  static async showProductDetailWithQuantity(ctx: Context, product: DbProduct, variant: DbVariant | null, quantity: number) {
    return showProductDetailWithQuantityDomain(ctx, product, variant, quantity)
  }

  static async handlePopularProducts(ctx: Context, manager: TelegramBotManager) {
    return handlePopularProductsDomain(ctx, manager)
  }

  static async handleProductSelection(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return handleProductSelectionDomain(ctx, buttonText, manager)
  }

  static async handleProductInfo(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    return handleProductInfoDomain(ctx, buttonText, manager)
  }

  static async showProductInfo(ctx: Context, productId: string, manager: TelegramBotManager) {
    return showProductInfoDomain(ctx, productId, manager)
  }

  static async handleStockUpdateInput(ctx: Context, input: string, manager: TelegramBotManager) {
    return handleStockUpdateInputDomain(ctx, input, manager)
  }
}
