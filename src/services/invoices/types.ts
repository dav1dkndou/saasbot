export type OptionalText = string | undefined

export interface ProductVariantInfo {
  name: string
  description?: string
}

export interface OrderItem {
  id: string
  product_name: string
  variant_name?: OptionalText
  quantity: number
  price: number
  total: number
  product_variants?: ProductVariantInfo
}

export interface CustomerInfo {
  first_name?: OptionalText
  last_name?: OptionalText
  email?: OptionalText
  username?: OptionalText
}

export type TransactionStatus = 'completed' | 'pending' | 'failed' | 'cancelled' | string

export interface TransactionData {
  id: string
  order_id?: OptionalText
  created_at: string
  total_amount: number
  admin_fee?: number
  status: TransactionStatus
  payment_status: string
  payment_method?: OptionalText
  notes?: OptionalText
  store_name?: OptionalText
  bot_name?: OptionalText
  user_name?: OptionalText
  order_items?: OrderItem[]
  customers?: CustomerInfo
}

export interface SettingValue {
  value: string
}

export interface SystemSettings {
  site_name?: SettingValue
  primary_color?: SettingValue
  secondary_color?: SettingValue
  footer_contact_email?: SettingValue
}

export interface CompanyConfig {
  name: string
  slogan: string
  email: string
  website: string
  logoText: string
  primaryColor: string
  secondaryColor: string
  accentColor: string
}

export interface GenerateInvoiceParams {
  transactionId: string
}

export interface GenerateInvoiceResult {
  success: boolean
  html: string
}
