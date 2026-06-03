import type { QueryObserverResult } from '@tanstack/react-query';

export type SubscriptionStatus = 'active' | 'trial' | 'suspended' | 'cancelled';
export type PaymentMethod = 'qris' | 'balance';

export interface UserProfile {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  username?: string;
  avatar_url?: string;
  phone?: string;
  subscription_status: SubscriptionStatus;
  subscription_plan: 'free' | 'basic' | 'pro' | string;
  subscription_expires_at?: string;
  balance: number;
  total_spent: number;
  created_at: string;
  updated_at: string;
}

export interface PlanInfo {
  plan_name: string | null;
  plan_slug: string | null;
  plan_tier: string;
  subscription?: {
    status: string;
    current_period_end: string | null;
    is_trial: boolean;
  };
}

export interface PlanInfoContextType {
  planInfo: PlanInfo | null;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<QueryObserverResult<PlanInfo, Error>>;
}

export interface FetchProfileParams {
  forceRefresh?: boolean;
  enabled?: boolean;
}

export interface ProfileData {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  subscription_plan: string;
  subscription_status: string;
  subscription_expires_at: string | null;
  balance: number;
}

export interface RevenueStats {
  totalRevenue: number;
  availableRevenue: number;
  totalWithdrawn: number;
  pendingWithdraw: number;
}

export interface ProfileStats {
  activeBots: number;
  totalStores: number;
  totalProducts: number;
  ordersThisMonth: number;
}

export interface NotificationSettings {
  email_notifications: boolean;
  push_notifications: boolean;
  marketing_emails: boolean;
}

export interface AutoRenewalSettings {
  enabled: boolean;
  payment_method: PaymentMethod;
}

export interface UpdateProfileParams {
  full_name?: string;
  phone?: string;
  email?: string;
  password?: string;
}
