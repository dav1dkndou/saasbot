import type { ReactNode } from 'react'

export type TransactionStatus = 'pending' | 'completed' | 'cancelled' | 'failed'
export type TransactionStatusFilter = 'all' | TransactionStatus
export type DateRangeValue = 'today' | '7d' | '30d' | '90d'
export type TransactionSortValue = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc'
export type PaymentStatus = 'pending' | 'paid' | 'confirmed' | 'refunded' | 'failed'

export interface ProductVariant {
  id: string
  name: string
  description?: string
  price: number
}

export interface TransactionItem {
  product_name: string
  variant_name?: string
  quantity: number
  price: number
  total: number
  product_variants?: ProductVariant
}

export interface Transaction {
  id: string
  order_id: string
  telegram_user_id: string
  customer_name: string
  customer_telegram?: string
  total_amount: number
  status: TransactionStatus
  raw_status?: string
  payment_status?: PaymentStatus
  payment_method?: string
  created_at: string
  updated_at: string
  notes?: string
  order_items?: TransactionItem[]
  store_name?: string
  bot_name?: string
}

export interface StatusMeta {
  colorClass: string
  icon: ReactNode
  label: string
}
