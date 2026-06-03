export type BotStatus = 'active' | 'inactive' | 'suspended' | 'error'
export type BillingCycle = 'monthly' | 'yearly' | 'permanent'
export type TransactionStatus = 'pending' | 'completed' | 'cancelled' | 'failed'
export type WithdrawalStatus = 'pending' | 'approved' | 'completed' | 'rejected'
export type SystemSettingType = 'text' | 'image' | 'json' | 'boolean'

export interface SuperAdminUser {
  id: string
  user_id: string
  email: string
  full_name: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at?: string
  balance: number
  total_spent: number
  created_at: string
  updated_at: string
  has_active_subscription: boolean
  is_trial: boolean
  trial_ends_at?: string
  current_period_end?: string
  plan_name: string
  plan_slug: string
  plan_price: number
  is_new_user: boolean
  days_since_registration: number
}

export interface UserStats {
  total_users: number
  new_users_24h: number
  users_with_subscriptions: number
  trial_users: number
  free_users: number
  basic_users: number
  pro_users: number
  plan_breakdown?: Record<string, number>
}

export interface SuperAdminStats {
  totalUsers: number
  activeUsers: number
  newUsersToday: number
  totalRevenue: number
}

export interface SuperAdminBot {
  id: string
  username: string
  name: string
  status: BotStatus
  webhook_url: string | null
  last_activity_at: string | null
  created_at: string
}

export interface PlanLimits {
  max_bots?: number
  max_products?: number
  max_transactions_per_month?: number
  bots?: number
  transactions?: number
  stores?: number
}

export interface SubscriptionPlan {
  id: string
  name: string
  slug: string
  price: number
  billing_cycle: BillingCycle
  features: string[]
  limits: PlanLimits
  is_active: boolean
  created_at: string
  annual_price?: number
  annual_discount_percentage?: number
  has_annual_option?: boolean
  plan_tier?: number
  trial_days?: number
  platform_fee_percentage: number
  is_permanent: boolean
  can_withdraw: boolean
  can_auto_renew: boolean
  description?: string
  badge_color: string
  sort_order: number
}

export interface TransactionOrderItem {
  product_name: string
  quantity: number
  price: number
  total: number
}

export interface Transaction {
  id: string
  order_id: string
  telegram_user_id: string
  customer_name: string
  customer_telegram?: string
  total_amount: number
  status: TransactionStatus
  payment_method?: string
  created_at: string
  updated_at: string
  notes?: string
  order_items?: TransactionOrderItem[]
  store_name?: string
  bot_name?: string
  user_email?: string
  user_full_name?: string
}

export interface TransactionPagination {
  page: number
  limit: number
  total_items: number
  total_pages: number
  has_next: boolean
  has_prev: boolean
}

export interface TransactionSummary {
  total_revenue: number
  total_transactions: number
  completed_transactions: number
  pending_transactions: number
  sampled: boolean
  sample_size: number
}

export interface TransactionFacets {
  statuses: string[]
  payment_methods: string[]
}

export interface SuperAdminTransactionsResponse {
  transactions: Transaction[]
  pagination: TransactionPagination
  summary: TransactionSummary
  facets: TransactionFacets
}

export interface WithdrawalRequest {
  id: string
  user_id: string
  amount: number
  status: WithdrawalStatus
  bank_account: string
  account_name: string
  created_at: string
  updated_at: string
}

export interface ActivityLog {
  id: string
  user_id: string
  action: string
  resource_type: string | null
  resource_id: string | null
  description: string | null
  ip_address: string | null
  user_agent: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface SystemSetting {
  value: unknown
  type: SystemSettingType
  description: string
  updated_at: string
}

export interface SystemSettings {
  site_name: SystemSetting
  navbar_logo: SystemSetting
  sidebar_logo: SystemSetting
  favicon: SystemSetting
  footer_description: SystemSetting
  footer_copyright: SystemSetting
  footer_contact_email: SystemSetting
  footer_contact_phone: SystemSetting
  footer_contact_address: SystemSetting
  social_links: SystemSetting
  footer_links: SystemSetting
  meta_description: SystemSetting
  meta_keywords: SystemSetting
  primary_color: SystemSetting
  secondary_color: SystemSetting
}

export interface SettingsApiResponse {
  success: boolean
  data: Partial<SystemSettings>
  error?: string
}

export interface UpdateSettingParams {
  settingKey: string
  settingValue: unknown
  settingType?: SystemSettingType
}

export interface UpdateSettingsParams {
  settings: Record<string, unknown>
}
