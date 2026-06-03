export type IsoDateTimeString = string
export type OptionalText = string | null

export type StorefrontProductType = 'digital' | 'physical' | string
export type StorefrontPaymentMethodType = 'qris' | 'balance' | string

export interface StorefrontBot {
  id: string
  name: string
  username: string
  description: string | null
  slug: string
  telegram_link: string
}

export interface StorefrontStore {
  id: string
  name: string
  description: string | null
  logo_url: string | null
  banner_url: string | null
}

export interface StorefrontVariant {
  id: string
  name: string
  description: string | null
  price: number
  stock: number
}

export interface StorefrontProduct {
  id: string
  name: string
  description: OptionalText
  price: number
  stock: number
  category: OptionalText
  image_url: OptionalText
  product_type: StorefrontProductType
  has_variants: boolean
  sales_count: number
  variants: StorefrontVariant[]
}

export interface StorefrontData {
  bot: StorefrontBot
  store: StorefrontStore
  products: StorefrontProduct[]
  total_products: number
}

export interface StorefrontOrderItem {
  id: string
  product_id: string
  product_name: string
  variant_id: OptionalText
  variant_name: OptionalText
  quantity: number
  price: number
  total: number
}

export interface StorefrontOrderAccount {
  id: string
  product_id: string
  email: string
  password: string
  status: string
  used_at: OptionalText
  expired_date: OptionalText
}

export interface StorefrontOrder {
  id: string
  total_amount: number
  currency: string
  status: string
  payment_status: string
  payment_method: OptionalText
  notes: OptionalText
  created_at: IsoDateTimeString
  updated_at: IsoDateTimeString
  items: StorefrontOrderItem[]
  accounts: StorefrontOrderAccount[]
}

export interface StorefrontCustomer {
  first_name: string
  telegram_id: number
  balance: number
  total_orders: number
  total_spent: number
  is_admin: boolean
}

export interface StorefrontOrdersResult {
  orders: StorefrontOrder[]
  pagination: {
    page: number
    limit: number
    total: number
    total_pages: number
  }
  customer: StorefrontCustomer
}

export interface CustomerSession {
  telegramId: number
  botId: string
  phone?: string
}

export interface PaymentMethod {
  id: string
  name: string
  type: StorefrontPaymentMethodType
  is_active: boolean
  fee_percent?: number
  fee_fixed?: number
}

export interface StorefrontDbStoreRow {
  id: string
  name: string
  description: OptionalText
  logo_url: OptionalText
  banner_url: OptionalText
  status: string
}

export interface StorefrontDbBotRow {
  id: string
  name: string
  username: string
  description: OptionalText
  slug: string
  status: string
  stores: StorefrontDbStoreRow[] | StorefrontDbStoreRow | null
}

export interface StorefrontDbVariantRow {
  id: string
  name: string
  description: OptionalText
  price: number | string
  stock_quantity: number | null
  is_active: boolean
  sort_order: number
}

export interface StorefrontDbProductRow {
  id: string
  name: string
  description: OptionalText
  price: number | string
  stock: number | null
  category: OptionalText
  image_url: OptionalText
  product_type: StorefrontProductType
  available_accounts: number | null
  product_variants?: StorefrontDbVariantRow[]
}

export interface StorefrontDbOrderItemRow {
  id: string
  product_id: string
  product_name: string
  variant_id: OptionalText
  variant_name: OptionalText
  quantity: number
  price: number | string
  total: number | string
}

export interface StorefrontDbOrderRow {
  id: string
  total_amount: number | string
  currency: string
  status: string
  payment_status: string
  payment_method: OptionalText
  notes: OptionalText
  created_at: IsoDateTimeString
  updated_at: IsoDateTimeString
  order_items?: StorefrontDbOrderItemRow[]
}

export interface StorefrontDbProductAccountRow {
  id: string
  order_id: string | null
  product_id: string
  email: string
  password: string
  status: string
  used_at: OptionalText
  expired_date: OptionalText
}

export interface StorefrontDbCustomerRow {
  first_name: string
  telegram_id: number
  balance: number
  total_orders: number
  total_spent: number
  is_admin: boolean
}

export interface StorefrontOwnerProfile {
  full_name: OptionalText
  telegram_username: OptionalText
}

export interface StorefrontOwnerContactRow {
  user_id: string
  profiles: StorefrontOwnerProfile | StorefrontOwnerProfile[] | null
}

export interface StorefrontCreateOrderItem {
  productId: string
  variantId?: string
  quantity: number
}

export interface CreateOrderParams {
  storeId: string
  telegramUserId: number
  items: StorefrontCreateOrderItem[]
  paymentMethod?: string
  notes?: string
}

export interface CreateOrderResult {
  orderId: string
  totalAmount: number
  status: string
  paymentStatus: string
}
