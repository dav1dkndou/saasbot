export type PaymentGateway = 'sakurupiah' | 'sekalipay'

export interface SubscriptionPayment {
  qr_link: string | null
  payment_link: string | null
  expires_at: string
}

export interface SubscriptionPlan {
  name: string
  slug: string
  price: number
  features: Record<string, boolean>
  limits: Record<string, number>
}

export interface SubscriptionTrialInfo {
  isActive: boolean
  endsAt: Date | null
  daysRemaining: number
}

export interface SubscriptionBillingInfo {
  nextDate: Date | null
  daysUntilBilling: number
  autoRenew: boolean
}

export interface UsageMetric {
  current: number
  limit: number
  percentage: number
  isApproachingLimit?: boolean
}

export interface SubscriptionUsage {
  transactions: UsageMetric
  bots: UsageMetric
  apiCalls: UsageMetric
  storage: UsageMetric
}

export interface SubscriptionWarnings {
  trialEndingSoon: boolean
  approachingTransactionLimit: boolean
  approachingBotLimit: boolean
  billingDueSoon: boolean
}

export interface SubscriptionStatus {
  hasSubscription: boolean
  subscription?: {
    id: string
    status: string
    plan: SubscriptionPlan
    trial: SubscriptionTrialInfo
    billing: SubscriptionBillingInfo
  }
  usage?: SubscriptionUsage
  warnings?: SubscriptionWarnings
}

export interface SubscriptionInvoiceData {
  id: string
  invoice: string
  user_id: string
  plan_slug: string
  plan_name: string
  plan_icon?: string
  total_amount: number
  customer_fee: number
  total_with_fee: number
  payment_status: string
  payment_method: string
  created_at: string
  payment: SubscriptionPayment
  is_expired: boolean
}

export interface SubscriptionInvoiceResponse {
  success: boolean
  invoice: SubscriptionInvoiceData
  error?: string
}

export interface StartTrialParams {
  userId: string
  planSlug: string
}

export interface StartTrialResponse {
  success: boolean
  message: string
  subscription?: {
    id: string
    plan_slug: string
    trial_ends_at: string
  }
}

export interface CreatePaymentParams {
  userId: string
  planSlug: string
}

export interface CreatePaymentResponse {
  success: boolean
  invoice?: string
  trx_id?: string
  transaction_id?: string
  qr_url?: string
  payment_link?: string
  expires_at?: string
  error?: string
  fallback?: boolean
  retry?: boolean
  isTimeout?: boolean
  userMessage?: string
  details?: string
  code?: string
}

export interface UpgradePlanParams {
  userId: string
  newPlanSlug: string
  paymentVerified?: boolean
}

export interface UpgradePlanResponse {
  success: boolean
  message: string
}

export interface PaymentGatewayResponse {
  gateway: PaymentGateway
}

export type PlanSlug = string

export interface TransactionLimits {
  max_transactions_per_month: number
}

export interface TransactionUsage {
  transactions_this_month: number
}

export interface TransactionLimitsData {
  subscription: {
    plan_name: string
    plan_slug: string
    is_trial: boolean
    status: string
  }
  limits: TransactionLimits
  usage: TransactionUsage
  usage_percentage: number
  can_process_transaction: boolean
  warning: {
    near_limit: boolean
    at_limit: boolean
  }
  message: string
}

export interface TransactionCheckParams {
  userId: string
  action: string
}

export interface TransactionCheckResult {
  allowed: boolean
  action: string
  current_usage: number
  limit: number
  remaining: string | number
  message: string
  upgrade_required: boolean
}
