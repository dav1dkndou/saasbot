import { createServiceRoleSupabase } from '@/lib/supabase'
import { NotFoundError, PaginationParams } from '@/features/common'
import { botsService } from '@/services/bots'

const TABLE_PRODUCTS = 'products'
const STATUS_ACTIVE = 'active'
const ERROR_FETCH_PRODUCTS = 'Failed to fetch products'
const ERROR_UPDATE_STOCK = 'Failed to update stock'

const PRODUCT_SELECT_FIELDS = `
  id,
  name,
  description,
  price,
  stock,
  status,
  product_type,
  available_accounts,
  category,
  image_url,
  created_at,
  updated_at
`

export interface Product {
  id: string
  name: string
  description: string | null
  price: number
  stock: number
  status: string
  product_type: string | null
  available_accounts: number | null
  category: string | null
  image_url: string | null
  created_at: string
  updated_at: string
}

export interface ProductListResult {
  data: Product[]
  total: number
  limit: number
  offset: number
}

export interface ProductFilters {
  status?: string
}

export class ProductsService {
  private supabase = createServiceRoleSupabase()

  private nowIso(): string {
    return new Date().toISOString()
  }

  private async getStoreIdsByBotToken(botToken: string): Promise<string[]> {
    const result = await botsService.validateBotAccess(botToken)

    if (!result.success || !result.data) {
      throw new NotFoundError('Bot')
    }

    if (result.data.storeIds.length === 0) {
      throw new NotFoundError('No stores found for this bot')
    }

    return result.data.storeIds
  }

  private async getProductsCount(storeIds: string[], status: string): Promise<number> {
    const { count } = await this.supabase
      .from(TABLE_PRODUCTS)
      .select('id', { count: 'exact', head: true })
      .in('store_id', storeIds)
      .eq('status', status)

    return count || 0
  }

  async getProductsByBotToken(
    botToken: string,
    pagination: PaginationParams,
    filters: ProductFilters = {}
  ): Promise<ProductListResult> {
    const storeIds = await this.getStoreIdsByBotToken(botToken)

    const status = filters.status || STATUS_ACTIVE

    const { data: products, error: productsError } = await this.supabase
      .from(TABLE_PRODUCTS)
      .select(PRODUCT_SELECT_FIELDS)
      .in('store_id', storeIds)
      .eq('status', status)
      .order('created_at', { ascending: false })
      .range(pagination.offset, pagination.offset + pagination.limit - 1)

    if (productsError) {
      console.error('[ProductService] Error fetching products:', productsError)
      throw new Error(ERROR_FETCH_PRODUCTS)
    }

    const count = await this.getProductsCount(storeIds, status)

    return {
      data: products || [],
      total: count,
      limit: pagination.limit,
      offset: pagination.offset,
    }
  }

  async getProductById(productId: string): Promise<Product> {
    const { data: product, error } = await this.supabase
      .from(TABLE_PRODUCTS)
      .select('*')
      .eq('id', productId)
      .single()

    if (error || !product) {
      throw new NotFoundError('Product')
    }

    return product
  }

  async updateStock(productId: string, quantity: number): Promise<void> {
    const { error } = await this.supabase
      .from(TABLE_PRODUCTS)
      .update({
        stock: quantity,
        updated_at: this.nowIso(),
      })
      .eq('id', productId)

    if (error) {
      console.error('[ProductService] Error updating stock:', error)
      throw new Error(ERROR_UPDATE_STOCK)
    }
  }

  async decrementStock(productId: string, amount: number = 1): Promise<void> {
    const product = await this.getProductById(productId)
    const newStock = Math.max(0, product.stock - amount)
    await this.updateStock(productId, newStock)
  }
}

export const productServerService = new ProductsService()
export const productsService = new ProductsService()
