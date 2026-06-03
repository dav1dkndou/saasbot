export type OrderTimestamp = string
export type OrderStatus = string
export type PaymentStatus = string
export type AccountStatus = string

export interface ApiErrorResponse {
  success: boolean
  error?: string
}

export interface ProductAccount {
  id: string
  email: string
  password: string
  status: AccountStatus
  used_at?: OrderTimestamp
}

export interface OrderItem {
  product_name: string
  product_type?: string
  quantity: number
  price: number
  total: number
}

export interface OrderDetail {
  id: string
  order_id: string
  telegram_user_id: number
  customer_name: string
  customer_telegram?: string
  subtotal: number
  admin_fee: number
  payment_fee: number
  discount: number
  total_amount: number
  status: OrderStatus
  payment_status?: PaymentStatus
  payment_method: string
  created_at: OrderTimestamp
  updated_at: OrderTimestamp
  notes?: string
  order_items?: OrderItem[]
  product_accounts?: ProductAccount[]
  accounts_count?: number
  store_name?: string
  bot_name?: string
}

export interface OrderDetailResponse extends ApiErrorResponse {
  order: OrderDetail
}
