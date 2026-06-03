export type BillingPeriod = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'cancelled' | 'expired' | 'pending' | 'past_due';
export type ExtendedSubscriptionStatus = SubscriptionStatus | 'inactive';
export type SubscriptionHistoryStatus = 'completed' | 'pending' | 'expired';
export type HistoryFilterStatus = SubscriptionHistoryStatus | 'all';
export type PaymentGateway = 'sekalipay' | 'sakurupiah';

export interface SubscriptionHistoryOptions {
  page?: number;
  limit?: number;
  status?: HistoryFilterStatus;
}

export interface NotificationPayload {
  type: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  slug: string;
  price: number;
  currency: string;
  billing_period: BillingPeriod;
  trial_days: number;
  features: Record<string, unknown>;
  limits: SubscriptionLimits;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionLimits {
  bots: number;
  transactions: number;
  transactions_per_month?: number;
  api_calls?: number;
  storage_mb?: number;
}

export interface UserSubscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  is_trial: boolean;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string;
  next_billing_date: string | null;
  auto_renew: boolean;
  cancel_at_period_end: boolean;
  subscription_plans: SubscriptionPlan;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionUsage {
  transactions_count: number;
  bots_created: number;
  api_calls_count: number;
  storage_used_mb: number;
}

export interface SubscriptionStatusResponse {
  hasSubscription: boolean;
  message?: string;
  subscription: {
    id: string | null;
    status: ExtendedSubscriptionStatus;
    plan: {
      name: string;
      slug: string;
      price: number;
      features: Record<string, unknown>;
      limits: SubscriptionLimits;
    };
    trial: {
      isActive: boolean;
      endsAt: Date | null;
      daysRemaining: number;
    };
    billing: {
      nextDate: Date | null;
      daysUntilBilling: number;
      autoRenew: boolean;
    };
  };
  usage: {
    transactions: UsageMetric;
    bots: UsageMetric;
    apiCalls: UsageMetric;
    storage: UsageMetric;
  };
  warnings: SubscriptionWarnings;
}

export interface UsageMetric {
  current: number;
  limit: number;
  percentage: number;
  isApproachingLimit?: boolean;
}

export interface SubscriptionWarnings {
  trialEndingSoon: boolean;
  approachingTransactionLimit: boolean;
  approachingBotLimit: boolean;
  billingDueSoon: boolean;
}

export interface StartTrialRequest {
  userId: string;
  planSlug: string;
}

export interface UpgradeRequest {
  userId: string;
  newPlanSlug: string;
  paymentVerified: boolean;
}

export interface CancelRequest {
  userId: string;
}

export interface SubscriptionTrialStartResponse {
  success: boolean;
  subscription: unknown;
  message: string;
}

export interface SubscriptionUpgradeResponse {
  success: boolean;
  subscription: unknown;
  isUpgrade: boolean;
  proratedAmount: number;
  message: string;
}

export interface SubscriptionCancelResponse {
  success: boolean;
  message: string;
  subscription: {
    plan: string;
    status: string;
    expires_at: string | null;
  };
}

export interface TransactionMetadata {
  is_subscription?: string;
  user_id?: string;
  payment_status?: SubscriptionHistoryStatus;
  expired_at?: string;
  expires_at?: string;
  completed_at?: string;
  plan_name?: string;
  plan_slug?: string;
  gateway?: PaymentGateway;
  payment_code?: string;
  payment_method?: string;
  fee?: number;
  customer_fee?: number;
  total?: number;
  total_with_fee?: number;
  sekalipay_ref_id?: string;
  sakurupiah_merchant_ref?: string;
  sekalipay_invoice?: string;
  sakurupiah_trx_id?: string;
  [key: string]: unknown;
}

export interface SubscriptionTransactionRecord {
  id: string;
  amount: string | number;
  created_at: string;
  metadata: TransactionMetadata | null;
}

export interface SubscriptionHistoryItem {
  id: string;
  invoice: string;
  gateway_invoice: string;
  plan_name: string;
  plan_slug: string;
  amount: number;
  fee: number;
  total: number;
  status: SubscriptionHistoryStatus;
  payment_gateway: PaymentGateway;
  payment_method: string;
  created_at: string;
  completed_at: string | null;
  expired_at: string | null;
}

export interface SubscriptionHistoryResponse {
  success: boolean;
  history: SubscriptionHistoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}
