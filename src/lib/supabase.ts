import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createClientComponentClient, createServerComponentClient, createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { getEnvWithFallback } from './env-validation';
import { logger } from './logger';

const getSupabaseUrl = () => getEnvWithFallback('NEXT_PUBLIC_SUPABASE_URL');
const getSupabaseAnonKey = () => getEnvWithFallback('NEXT_PUBLIC_SUPABASE_ANON_KEY');

const serviceRoleAuthConfig = {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
} as const;

let _supabaseClient: SupabaseClient | null = null;

const getOrCreateSupabaseClient = (): SupabaseClient => {
  if (!_supabaseClient) {
    _supabaseClient = createClient(getSupabaseUrl(), getSupabaseAnonKey());
  }
  return _supabaseClient;
};

const createAuthHelperCookieOptions = async () => {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  return { cookies: () => cookieStore };
};

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const client = getOrCreateSupabaseClient();
    const value = Reflect.get(client as object, prop, receiver);

    if (typeof value === 'function') {
      return value.bind(client);
    }

    return value;
  }
});

export const createServiceRoleSupabase = () => {
  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    logger.warn('SUPABASE_SERVICE_ROLE_KEY not found, using anon key (RLS may block access)');
    return createClient(supabaseUrl, supabaseAnonKey);
  }

  if (process.env.NODE_ENV === 'development') {
    logger.dev('Using service role key for bot operations');
  }

  return createClient(supabaseUrl, serviceRoleKey, serviceRoleAuthConfig);
};

export const createClientComponentSupabase = () => {
  try {
    return createClientComponentClient();
  } catch (error) {
    logger.error(' [Supabase] Failed to create client component client:', error);
    throw new Error('Failed to create Supabase client. Please check environment variables.');
  }
};

export const createSafeClientComponentClient = () => {
  try {
    const url = getSupabaseUrl();
    const key = getSupabaseAnonKey();
    if (!url || !key) {
      throw new Error('Supabase environment variables not available');
    }

    return createClientComponentClient();
  } catch (error) {
    logger.error(' [Supabase] Failed to create safe client:', error);
    return null;
  }
};

export const createServerSupabase = async () => {
  const cookieOptions = await createAuthHelperCookieOptions();
  return createServerComponentClient(
    cookieOptions as unknown as Parameters<typeof createServerComponentClient>[0]
  );
};

export const createRouteHandlerSupabase = async () => {
  const cookieOptions = await createAuthHelperCookieOptions();
  return createRouteHandlerClient(
    cookieOptions as unknown as Parameters<typeof createRouteHandlerClient>[0]
  );
};

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          user_id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          phone: string | null;
          company_name: string | null;
          balance: number;
          total_spent: number;
          subscription_plan: 'free' | 'basic' | 'pro';
          subscription_status: 'active' | 'trial' | 'suspended' | 'cancelled';
          subscription_expires_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          email: string;
          full_name?: string | null;
          avatar_url?: string | null;
          phone?: string | null;
          company_name?: string | null;
          balance?: number;
          total_spent?: number;
          subscription_plan?: 'free' | 'basic' | 'pro';
          subscription_status?: 'active' | 'trial' | 'suspended' | 'cancelled';
          subscription_expires_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          email?: string;
          full_name?: string | null;
          avatar_url?: string | null;
          phone?: string | null;
          company_name?: string | null;
          balance?: number;
          total_spent?: number;
          subscription_plan?: 'free' | 'basic' | 'pro';
          subscription_status?: 'active' | 'trial' | 'suspended' | 'cancelled';
          subscription_expires_at?: string | null;
        };
      };
      subscription_plans: {
        Row: {
          id: string;
          name: string;
          slug: string;
          price: number;
          billing_cycle: 'monthly' | 'yearly';
          features: Record<string, unknown>;
          limits: Record<string, unknown>;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          price: number;
          billing_cycle: 'monthly' | 'yearly';
          features: Record<string, unknown>;
          limits?: Record<string, unknown>;
          is_active?: boolean;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          price?: number;
          billing_cycle?: 'monthly' | 'yearly';
          features?: Record<string, unknown>;
          limits?: Record<string, unknown>;
          is_active?: boolean;
        };
      };
      user_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          plan_id: string;
          status: 'active' | 'cancelled' | 'expired' | 'suspended';
          current_period_start: string;
          current_period_end: string;
          auto_renew: boolean;
          payment_method_id: string | null;
          is_trial: boolean;
          trial_started_at: string | null;
          trial_ends_at: string | null;
          converted_from_trial: boolean;
          next_billing_date: string | null;
          payment_gateway_subscription_id: string | null;
          last_payment_attempt: string | null;
          payment_failure_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          plan_id: string;
          status?: 'active' | 'cancelled' | 'expired' | 'suspended';
          current_period_start: string;
          current_period_end: string;
          auto_renew?: boolean;
          payment_method_id?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          plan_id?: string;
          status?: 'active' | 'cancelled' | 'expired' | 'suspended';
          current_period_start?: string;
          current_period_end?: string;
          auto_renew?: boolean;
          payment_method_id?: string | null;
        };
      };
      payments: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          currency: string;
          status: 'pending' | 'completed' | 'failed' | 'cancelled' | 'refunded';
          payment_method: 'bank_transfer' | 'qris' | 'e_wallet' | 'credit_card' | null;
          payment_gateway: string | null;
          gateway_transaction_id: string | null;
          gateway_reference: string | null;
          description: string | null;
          metadata: Record<string, unknown>;
          paid_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          amount: number;
          currency?: string;
          status?: 'pending' | 'completed' | 'failed' | 'cancelled' | 'refunded';
          payment_method?: 'bank_transfer' | 'qris' | 'e_wallet' | 'credit_card' | null;
          payment_gateway?: string | null;
          gateway_transaction_id?: string | null;
          gateway_reference?: string | null;
          description?: string | null;
          metadata?: Record<string, unknown>;
          paid_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          amount?: number;
          currency?: string;
          status?: 'pending' | 'completed' | 'failed' | 'cancelled' | 'refunded';
          payment_method?: 'bank_transfer' | 'qris' | 'e_wallet' | 'credit_card' | null;
          payment_gateway?: string | null;
          gateway_transaction_id?: string | null;
          gateway_reference?: string | null;
          description?: string | null;
          metadata?: Record<string, unknown>;
          paid_at?: string | null;
        };
      };
      bots: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          telegram_token: string;
          username: string;
          description: string | null;
          status: 'active' | 'inactive' | 'suspended' | 'error';
          webhook_url: string | null;
          settings: Record<string, unknown>;
          usage_count: number;
          last_activity_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          telegram_token: string;
          username: string;
          description?: string | null;
          status?: 'active' | 'inactive' | 'suspended' | 'error';
          webhook_url?: string | null;
          settings?: Record<string, unknown>;
          usage_count?: number;
          last_activity_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          telegram_token?: string;
          username?: string;
          description?: string | null;
          status?: 'active' | 'inactive' | 'suspended' | 'error';
          webhook_url?: string | null;
          settings?: Record<string, unknown>;
          usage_count?: number;
          last_activity_at?: string | null;
        };
      };
      balance_transactions: {
        Row: {
          id: string;
          user_id: string;
          type: 'credit' | 'debit' | 'refund';
          amount: number;
          balance_before: number;
          balance_after: number;
          description: string;
          reference_type: 'subscription' | 'top_up' | 'bot_usage' | 'message_cost' | 'api_call' | null;
          reference_id: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: 'credit' | 'debit' | 'refund';
          amount: number;
          balance_before: number;
          balance_after: number;
          description: string;
          reference_type?: 'subscription' | 'top_up' | 'bot_usage' | 'message_cost' | 'api_call' | null;
          reference_id?: string | null;
          metadata?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          user_id?: string;
          type?: 'credit' | 'debit' | 'refund';
          amount?: number;
          balance_before?: number;
          balance_after?: number;
          description?: string;
          reference_type?: 'subscription' | 'top_up' | 'bot_usage' | 'message_cost' | 'api_call' | null;
          reference_id?: string | null;
          metadata?: Record<string, unknown>;
        };
      };
      user_usage_tracking: {
        Row: {
          id: string;
          user_id: string;
          month_year: string;
          transactions_count: number;
          bots_created: number;
          api_calls_count: number;
          storage_used_mb: number;
          last_updated: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          month_year: string;
          transactions_count?: number;
          bots_created?: number;
          api_calls_count?: number;
          storage_used_mb?: number;
        };
        Update: {
          id?: string;
          user_id?: string;
          month_year?: string;
          transactions_count?: number;
          bots_created?: number;
          api_calls_count?: number;
          storage_used_mb?: number;
          last_updated?: string;
        };
      };
      bot_usage: {
        Row: {
          id: string;
          bot_id: string;
          user_id: string;
          usage_type: 'message_sent' | 'message_received' | 'api_call' | 'webhook_call' | 'order_processed' | 'product_delivered';
          count: number;
          cost: number;
          date: string;
          hour: number;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          id?: string;
          bot_id: string;
          user_id: string;
          usage_type: 'message_sent' | 'message_received' | 'api_call' | 'webhook_call' | 'order_processed' | 'product_delivered';
          count?: number;
          cost?: number;
          date?: string;
          hour?: number;
          metadata?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          bot_id?: string;
          user_id?: string;
          usage_type?: 'message_sent' | 'message_received' | 'api_call' | 'webhook_call' | 'order_processed' | 'product_delivered';
          count?: number;
          cost?: number;
          date?: string;
          hour?: number;
          metadata?: Record<string, unknown>;
        };
      };
      stores: {
        Row: {
          id: string;
          user_id: string;
          bot_id: string;
          name: string;
          description: string | null;
          logo_url: string | null;
          status: 'active' | 'inactive' | 'suspended';
          settings: Record<string, unknown>;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          bot_id: string;
          name: string;
          description?: string | null;
          logo_url?: string | null;
          status?: 'active' | 'inactive' | 'suspended';
          settings?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          user_id?: string;
          bot_id?: string;
          name?: string;
          description?: string | null;
          logo_url?: string | null;
          status?: 'active' | 'inactive' | 'suspended';
          settings?: Record<string, unknown>;
        };
      };
      products: {
        Row: {
          id: string;
          store_id: string;
          name: string;
          description: string | null;
          price: number;
          stock: number;
          category: string | null;
          image_url: string | null;
          status: 'active' | 'inactive' | 'out_of_stock';
          sku: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          name: string;
          description?: string | null;
          price: number;
          stock?: number;
          category?: string | null;
          image_url?: string | null;
          status?: 'active' | 'inactive' | 'out_of_stock';
          sku?: string | null;
          metadata?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          store_id?: string;
          name?: string;
          description?: string | null;
          price?: number;
          stock?: number;
          category?: string | null;
          image_url?: string | null;
          status?: 'active' | 'inactive' | 'out_of_stock';
          sku?: string | null;
          metadata?: Record<string, unknown>;
        };
      };
      customers: {
        Row: {
          id: string;
          telegram_id: number;
          username: string | null;
          first_name: string;
          last_name: string | null;
          phone: string | null;
          email: string | null;
          language_code: string;
          total_orders: number;
          total_spent: number;
          last_interaction: string;
          status: 'active' | 'blocked' | 'inactive';
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          telegram_id: number;
          username?: string | null;
          first_name: string;
          last_name?: string | null;
          phone?: string | null;
          email?: string | null;
          language_code?: string;
          total_orders?: number;
          total_spent?: number;
          last_interaction?: string;
          status?: 'active' | 'blocked' | 'inactive';
          notes?: string | null;
        };
        Update: {
          id?: string;
          telegram_id?: number;
          username?: string | null;
          first_name?: string;
          last_name?: string | null;
          phone?: string | null;
          email?: string | null;
          language_code?: string;
          total_orders?: number;
          total_spent?: number;
          last_interaction?: string;
          status?: 'active' | 'blocked' | 'inactive';
          notes?: string | null;
        };
      };
      orders: {
        Row: {
          id: string;
          store_id: string;
          customer_id: string | null;
          telegram_user_id: number;
          user_name: string;
          total_amount: number;
          currency: string;
          status: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
          payment_status: 'pending' | 'paid' | 'confirmed' | 'refunded' | 'failed';
          payment_method: string | null;
          notes: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          customer_id?: string | null;
          telegram_user_id: number;
          user_name: string;
          total_amount: number;
          currency?: string;
          status?: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
          payment_status?: 'pending' | 'paid' | 'confirmed' | 'refunded' | 'failed';
          payment_method?: string | null;
          notes?: string | null;
          metadata?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          store_id?: string;
          customer_id?: string | null;
          telegram_user_id?: number;
          user_name?: string;
          total_amount?: number;
          currency?: string;
          status?: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
          payment_status?: 'pending' | 'paid' | 'confirmed' | 'refunded' | 'failed';
          payment_method?: string | null;
          notes?: string | null;
          metadata?: Record<string, unknown>;
        };
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          price: number;
          total: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          product_id: string;
          product_name: string;
          quantity?: number;
          price: number;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: string;
          product_name?: string;
          quantity?: number;
          price?: number;
        };
      };
      daily_stats: {
        Row: {
          id: string;
          user_id: string;
          bot_id: string;
          date: string;
          messages_sent: number;
          messages_received: number;
          orders_count: number;
          revenue: number;
          usage_cost: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          bot_id: string;
          date?: string;
          messages_sent?: number;
          messages_received?: number;
          orders_count?: number;
          revenue?: number;
          usage_cost?: number;
        };
        Update: {
          id?: string;
          user_id?: string;
          bot_id?: string;
          date?: string;
          messages_sent?: number;
          messages_received?: number;
          orders_count?: number;
          revenue?: number;
          usage_cost?: number;
        };
      };
      activity_logs: {
        Row: {
          id: string;
          user_id: string;
          action: string;
          resource_type: string | null;
          resource_id: string | null;
          description: string | null;
          ip_address: string | null;
          user_agent: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          action: string;
          resource_type?: string | null;
          resource_id?: string | null;
          description?: string | null;
          ip_address?: string | null;
          user_agent?: string | null;
          metadata?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          user_id?: string;
          action?: string;
          resource_type?: string | null;
          resource_id?: string | null;
          description?: string | null;
          ip_address?: string | null;
          user_agent?: string | null;
          metadata?: Record<string, unknown>;
        };
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          type: 'info' | 'warning' | 'error' | 'success';
          title: string;
          message: string;
          is_read: boolean;
          action_url: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: 'info' | 'warning' | 'error' | 'success';
          title: string;
          message: string;
          is_read?: boolean;
          action_url?: string | null;
          metadata?: Record<string, unknown>;
        };
        Update: {
          id?: string;
          user_id?: string;
          type?: 'info' | 'warning' | 'error' | 'success';
          title?: string;
          message?: string;
          is_read?: boolean;
          action_url?: string | null;
          metadata?: Record<string, unknown>;
        };
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
  };
}
