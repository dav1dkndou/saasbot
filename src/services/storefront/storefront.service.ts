import { createServiceRoleSupabase } from '@/lib/supabase'
import { decrypt } from '@/lib/encryption'
import {
  IsoDateTimeString,
  StorefrontData,
  StorefrontProduct,
  StorefrontOrdersResult,
  StorefrontOrder,
  CustomerSession,
  PaymentMethod,
  StorefrontDbBotRow,
  StorefrontDbStoreRow,
  StorefrontDbProductRow,
  StorefrontDbVariantRow,
  StorefrontDbOrderRow,
  StorefrontDbOrderItemRow,
  StorefrontDbProductAccountRow,
  StorefrontDbCustomerRow,
  StorefrontOwnerContactRow,
  StorefrontOwnerProfile,
} from './types'

const TABLE_BOTS = 'bots'
const TABLE_STORES = 'stores'
const TABLE_PRODUCTS = 'products'
const TABLE_PRODUCT_ACCOUNTS = 'product_accounts'
const TABLE_ORDERS = 'orders'
const TABLE_CUSTOMERS = 'customers'
const TABLE_USER_SETTINGS = 'user_settings'

const STATUS_ACTIVE = 'active'
const STATUS_USED = 'used'
const STATUS_AVAILABLE = 'available'

const ERROR_STORE_NOT_FOUND = 'Store not found'
const ERROR_STORE_INACTIVE = 'Store is currently inactive'
const ERROR_STORE_CONFIG_NOT_FOUND = 'Store configuration not found'
const ERROR_UNAUTHORIZED = 'Unauthorized for this store'
const ERROR_CUSTOMER_NOT_FOUND = 'Customer not found'
const ERROR_FETCH_ORDERS = 'Failed to fetch orders'
const DEFAULT_PRODUCT_NAME = 'Produk Digital'

const PAID_ORDER_STATUSES = ['paid', 'confirmed']

const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [
  { id: 'qris', name: 'QRIS', type: 'qris', is_active: true },
  { id: 'balance', name: 'Saldo', type: 'balance', is_active: true },
]

export class StorefrontService {
  private supabase = createServiceRoleSupabase()

  private toNumber(value: number | string | null | undefined): number {
    if (typeof value === 'number') {
      return value
    }

    if (typeof value === 'string') {
      const parsed = parseFloat(value)
      return Number.isNaN(parsed) ? 0 : parsed
    }

    return 0
  }

  private getStoreFromBot(bot: StorefrontDbBotRow): StorefrontDbStoreRow | null {
    if (Array.isArray(bot.stores)) {
      return bot.stores.length > 0 ? bot.stores[0] : null
    }

    if (bot.stores && typeof bot.stores === 'object') {
      return bot.stores
    }

    return null
  }

  private normalizeVariants(product: StorefrontDbProductRow): StorefrontDbVariantRow[] {
    return (product.product_variants || [])
      .filter(variant => variant.is_active)
      .sort((a, b) => a.sort_order - b.sort_order)
  }

  private getProductStock(
    product: StorefrontDbProductRow,
    variants: StorefrontDbVariantRow[],
    digitalStockData: Record<string, number>,
    digitalStockByVariant: Record<string, number>
  ): number {
    if (product.product_type === 'digital' && variants.length > 0) {
      return variants.reduce((sum, variant) => sum + (digitalStockByVariant[variant.id] || 0), 0)
    }

    if (product.product_type === 'digital') {
      return digitalStockData[product.id] || 0
    }

    if (variants.length > 0) {
      return variants.reduce((sum, variant) => sum + (variant.stock_quantity || 0), 0)
    }

    return product.stock || 0
  }

  private decryptCredential(value: string, isEmail: boolean): string {
    try {
      if (isEmail && value && value.length > 20 && !value.includes('@')) {
        return decrypt(value)
      }

      if (!isEmail && value && value.length > 20 && !value.includes(' ')) {
        return decrypt(value)
      }

      return value
    } catch {
      return value
    }
  }

  private mapOrderAccounts(
    orderId: string,
    productAccounts: StorefrontDbProductAccountRow[]
  ) {
    return productAccounts
      .filter(account => account.order_id === orderId)
      .map(account => ({
        id: account.id,
        product_id: account.product_id,
        email: this.decryptCredential(account.email, true),
        password: this.decryptCredential(account.password, false),
        status: account.status,
        used_at: account.used_at,
        expired_date: account.expired_date,
      }))
  }

  private normalizeOwnerProfile(
    profile: StorefrontOwnerProfile | StorefrontOwnerProfile[] | null
  ): StorefrontOwnerProfile | null {
    if (Array.isArray(profile)) {
      return profile.length > 0 ? profile[0] : null
    }

    return profile || null
  }

  async getStorefrontBySlug(slug: string): Promise<StorefrontData> {
    const { data: bot, error: botError } = await this.supabase
      .from(TABLE_BOTS)
      .select(`
        id,
        name,
        username,
        description,
        slug,
        status,
        stores (
          id,
          name,
          description,
          logo_url,
          banner_url,
          status
        )
      `)
      .eq('slug', slug.toLowerCase())
      .single()

    if (botError || !bot) {
      throw new Error(ERROR_STORE_NOT_FOUND)
    }

    const typedBot = bot as unknown as StorefrontDbBotRow

    if (typedBot.status !== STATUS_ACTIVE) {
      throw new Error(ERROR_STORE_INACTIVE)
    }

    const store = this.getStoreFromBot(typedBot)

    if (!store) {
      throw new Error(ERROR_STORE_CONFIG_NOT_FOUND)
    }

    const products = await this.getStoreProducts(store.id)

    return {
      bot: {
        id: typedBot.id,
        name: typedBot.name,
        username: typedBot.username,
        description: typedBot.description,
        slug: typedBot.slug,
        telegram_link: `https://t.me/${typedBot.username}`,
      },
      store: {
        id: store.id,
        name: store.name,
        description: store.description,
        logo_url: store.logo_url,
        banner_url: store.banner_url,
      },
      products,
      total_products: products.length,
    }
  }

  async getStoreProducts(storeId: string): Promise<StorefrontProduct[]> {
    const { data: products, error: productsError } = await this.supabase
      .from(TABLE_PRODUCTS)
      .select(`
        id,
        name,
        description,
        price,
        stock,
        category,
        image_url,
        status,
        product_type,
        available_accounts,
        product_variants (
          id,
          name,
          description,
          price,
          stock_quantity,
          is_active,
          sort_order
        )
      `)
      .eq('store_id', storeId)
      .eq('status', STATUS_ACTIVE)
      .order('created_at', { ascending: false })

    if (productsError) {
      console.error('Failed to fetch products:', productsError)
      return []
    }

    const typedProducts = (products || []) as StorefrontDbProductRow[]
    const productIds = typedProducts.map(product => product.id)
    const { salesData, digitalStockData, digitalStockByVariant } = await this.getProductStats(productIds)

    return this.formatProducts(typedProducts, salesData, digitalStockData, digitalStockByVariant)
  }

  private async getProductStats(productIds: string[]) {
    const salesData: Record<string, number> = {}
    const digitalStockData: Record<string, number> = {}
    const digitalStockByVariant: Record<string, number> = {}

    if (productIds.length === 0) {
      return { salesData, digitalStockData, digitalStockByVariant }
    }

    const { data: salesCount } = await this.supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select('product_id')
      .in('product_id', productIds)
      .eq('status', STATUS_USED)

      ; (salesCount || []).forEach((sale: { product_id: string }) => {
        salesData[sale.product_id] = (salesData[sale.product_id] || 0) + 1
      })

    const { data: availableStockData } = await this.supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select('product_id')
      .in('product_id', productIds)
      .eq('status', STATUS_AVAILABLE)

      ; (availableStockData || []).forEach((account: { product_id: string }) => {
        digitalStockData[account.product_id] = (digitalStockData[account.product_id] || 0) + 1
      })

    const { data: variantStockData } = await this.supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select('variant_id')
      .in('product_id', productIds)
      .eq('status', STATUS_AVAILABLE)
      .not('variant_id', 'is', null)

      ; (variantStockData || []).forEach((account: { variant_id: string | null }) => {
        if (account.variant_id) {
          digitalStockByVariant[account.variant_id] = (digitalStockByVariant[account.variant_id] || 0) + 1
        }
      })

    return { salesData, digitalStockData, digitalStockByVariant }
  }

  private formatProducts(
    products: StorefrontDbProductRow[],
    salesData: Record<string, number>,
    digitalStockData: Record<string, number>,
    digitalStockByVariant: Record<string, number>
  ): StorefrontProduct[] {
    const formattedProducts = products.map(product => {
      const variants = this.normalizeVariants(product)
      const totalStock = this.getProductStock(
        product,
        variants,
        digitalStockData,
        digitalStockByVariant
      )

      const formattedVariants = variants.map(variant => {
        let variantStock = variant.stock_quantity || 0
        if (product.product_type === 'digital') {
          variantStock = digitalStockByVariant[variant.id] || 0
        }

        return {
          id: variant.id,
          name: variant.name,
          description: variant.description,
          price: this.toNumber(variant.price),
          stock: variantStock,
        }
      })

      return {
        id: product.id,
        name: product.name,
        description: product.description,
        price: this.toNumber(product.price),
        stock: totalStock,
        category: product.category,
        image_url: product.image_url,
        product_type: product.product_type,
        has_variants: variants.length > 0,
        sales_count: salesData[product.id] || 0,
        variants: formattedVariants,
      }
    })

    return formattedProducts.sort((a, b) => b.sales_count - a.sales_count)
  }

  async getCustomerOrders(
    session: CustomerSession,
    botSlug: string,
    page: number = 1,
    limit: number = 10
  ): Promise<StorefrontOrdersResult> {
    const offset = (page - 1) * limit

    const { data: bot, error: botError } = await this.supabase
      .from(TABLE_BOTS)
      .select('id, name, slug')
      .eq('slug', botSlug.toLowerCase())
      .single()

    if (botError || !bot) {
      throw new Error(ERROR_STORE_NOT_FOUND)
    }

    if (session.botId !== bot.id) {
      throw new Error(ERROR_UNAUTHORIZED)
    }

    const { data: store, error: storeError } = await this.supabase
      .from(TABLE_STORES)
      .select('id')
      .eq('bot_id', bot.id)
      .single()

    if (storeError || !store) {
      throw new Error(ERROR_STORE_CONFIG_NOT_FOUND)
    }

    const { data: customer, error: customerError } = await this.supabase
      .from(TABLE_CUSTOMERS)
      .select('first_name, telegram_id, balance, total_orders, total_spent, is_admin')
      .eq('bot_id', bot.id)
      .eq('telegram_id', session.telegramId)
      .single()

    if (customerError || !customer) {
      throw new Error(ERROR_CUSTOMER_NOT_FOUND)
    }

    const typedCustomer = customer as unknown as StorefrontDbCustomerRow

    const { count: totalCount } = await this.supabase
      .from(TABLE_ORDERS)
      .select('*', { count: 'exact', head: true })
      .eq('telegram_user_id', session.telegramId)
      .eq('store_id', store.id)

    const { data: orders, error: ordersError } = await this.supabase
      .from(TABLE_ORDERS)
      .select(`
        id,
        total_amount,
        currency,
        status,
        payment_status,
        payment_method,
        notes,
        created_at,
        updated_at,
        order_items (
          id,
          product_id,
          product_name,
          variant_id,
          variant_name,
          quantity,
          price,
          total
        )
      `)
      .eq('telegram_user_id', session.telegramId)
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (ordersError) {
      throw new Error(ERROR_FETCH_ORDERS)
    }

    const typedOrders = (orders || []) as StorefrontDbOrderRow[]
    const orderIds = typedOrders.map(order => order.id)
    const productAccounts = await this.getOrderAccounts(orderIds)

    const formattedOrders = this.formatOrders(typedOrders, productAccounts)

    const { data: paidOrders } = await this.supabase
      .from(TABLE_ORDERS)
      .select('total_amount')
      .eq('telegram_user_id', session.telegramId)
      .eq('store_id', store.id)
      .in('payment_status', PAID_ORDER_STATUSES)

    const totalSpent = (paidOrders || []).reduce(
      (sum, order: { total_amount: number | string }) =>
        sum + this.toNumber(order.total_amount),
      0
    )

    const { count: totalOrdersCount } = await this.supabase
      .from(TABLE_ORDERS)
      .select('*', { count: 'exact', head: true })
      .eq('telegram_user_id', session.telegramId)
      .eq('store_id', store.id)
      .in('payment_status', PAID_ORDER_STATUSES)

    return {
      orders: formattedOrders,
      pagination: {
        page,
        limit,
        total: totalCount || 0,
        total_pages: Math.ceil((totalCount || 0) / limit),
      },
      customer: {
        first_name: typedCustomer.first_name,
        telegram_id: typedCustomer.telegram_id,
        balance: typedCustomer.balance,
        total_orders: totalOrdersCount || 0,
        total_spent: totalSpent,
        is_admin: typedCustomer.is_admin,
      },
    }
  }

  private async getOrderAccounts(orderIds: string[]): Promise<StorefrontDbProductAccountRow[]> {
    if (orderIds.length === 0) return []

    const { data: accounts, error } = await this.supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select(`
        id,
        order_id,
        product_id,
        email,
        password,
        status,
        used_at,
        expired_date
      `)
      .in('order_id', orderIds)

    if (error) {
      console.error('Error fetching accounts:', error)
      return []
    }

    return ((accounts || []) as StorefrontDbProductAccountRow[]).filter(
      account => Boolean(account.order_id)
    )
  }

  private formatOrders(
    orders: StorefrontDbOrderRow[],
    productAccounts: StorefrontDbProductAccountRow[]
  ): StorefrontOrder[] {
    return orders.map(order => {
      const orderAccounts = this.mapOrderAccounts(order.id, productAccounts)

      return {
        id: order.id,
        total_amount: this.toNumber(order.total_amount),
        currency: order.currency,
        status: order.status,
        payment_status: order.payment_status,
        payment_method: order.payment_method,
        notes: order.notes,
        created_at: order.created_at as IsoDateTimeString,
        updated_at: order.updated_at as IsoDateTimeString,
        items: (order.order_items || []).map((item: StorefrontDbOrderItemRow) => ({
          id: item.id,
          product_id: item.product_id,
          product_name: item.product_name || DEFAULT_PRODUCT_NAME,
          variant_id: item.variant_id,
          variant_name: item.variant_name,
          quantity: item.quantity,
          price: this.toNumber(item.price),
          total: this.toNumber(item.total),
        })),
        accounts: orderAccounts,
      }
    })
  }

  async getPaymentMethods(storeId: string): Promise<PaymentMethod[]> {
    const { data: store, error } = await this.supabase
      .from(TABLE_STORES)
      .select('user_id')
      .eq('id', storeId)
      .single()

    if (error || !store) {
      throw new Error(ERROR_STORE_NOT_FOUND)
    }

    const { data: settings } = await this.supabase
      .from(TABLE_USER_SETTINGS)
      .select('payment_methods')
      .eq('user_id', store.user_id)
      .single()

    if (!settings?.payment_methods) {
      return DEFAULT_PAYMENT_METHODS
    }

    return settings.payment_methods
  }

  async getOwnerContact(
    storeId: string
  ): Promise<{ name: string; telegram: string | null }> {
    const { data: store, error } = await this.supabase
      .from(TABLE_STORES)
      .select(`
        user_id,
        profiles:user_id (
          full_name,
          telegram_username
        )
      `)
      .eq('id', storeId)
      .single()

    if (error || !store) {
      throw new Error(ERROR_STORE_NOT_FOUND)
    }

    const ownerRow = store as unknown as StorefrontOwnerContactRow
    const profile = this.normalizeOwnerProfile(ownerRow.profiles)

    return {
      name: profile?.full_name || 'Store Owner',
      telegram: profile?.telegram_username || null,
    }
  }
}

export const storefrontService = new StorefrontService()
