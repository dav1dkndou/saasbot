import type { User as SupabaseUser } from '@supabase/supabase-js';

export type SubscriptionStatus = 'active' | 'trial' | 'suspended' | 'cancelled';

export type PlanLimits = {
  bots?: number;
  max_bots?: number;
  transactions?: number;
  max_messages_per_month?: number;
  [key: string]: unknown;
};

export type PlanFeatures = string[] | Record<string, unknown>;

export interface SubscriptionPlan {
  id: string;
  name: string;
  slug: string;
  price: number;
  billing_cycle: string;
  features: PlanFeatures;
  limits: PlanLimits;
  is_active: boolean;
  created_at: string;
}

export interface PlanDisplay {
  id: string;
  name: string;
  slug: string;
  price: number;
  features: string[];
  color: string;
  icon: string;
  description?: string;
  popular?: boolean;
}

export interface FetchPlansParams {
  refresh?: boolean;
}

export interface UserProfile {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
  phone?: string;
  subscription_status: SubscriptionStatus;
  subscription_plan: string;
  subscription_expires_at?: string;
  balance: number;
  total_spent: number;
  created_at: string;
  updated_at: string;
}

export interface AuthContextType {
  user: SupabaseUser | null;
  profile: UserProfile | null;
  isLoadingUser: boolean;
  isLoadingProfile: boolean;
  userError: string | null;
  profileError: string | null;
  isAuthenticated: boolean;
  refetchUser: () => Promise<void>;
  refetchProfile: () => Promise<void>;
}

export interface SubscriptionLimits {
  subscription: {
    plan_name: string;
    plan_slug: string;
    is_trial: boolean;
    status: string;
  };
  limits: {
    max_bots: number;
    max_stores: number;
    max_products_per_store: number;
    max_orders_per_month: number;
  };
  usage: {
    bots: number;
    stores: number;
    products: number;
    orders_this_month: number;
  };
  usage_percentages: {
    bots: number;
    stores: number;
    products: number;
    orders: number;
  };
  can_create_bot: boolean;
  can_create_store: boolean;
  can_process_orders: boolean;
  warnings: {
    bots_near_limit: boolean;
    stores_near_limit: boolean;
    products_near_limit: boolean;
    orders_near_limit: boolean;
  };
}
