import { createServiceRoleSupabase } from './supabase';
import { initSupabaseOptimizer, getSupabaseOptimizer } from './supabase-optimizer';
import { logger } from './logger';

type QueryFilterOperator = 'eq' | 'in' | 'gte' | 'lte' | 'ilike';
type QueryFilter = [column: string, operator: QueryFilterOperator, value: unknown];

type BotRow = {
  id: string;
  user_id: string;
  name: string;
  status: string;
  slug: string | null;
  username?: string | null;
};

type ProfileRow = {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string | null;
  subscription_plan?: string | null;
  subscription_status?: string | null;
  subscription_expires_at?: string | null;
  balance?: number | null;
};

type StoreRow = {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  created_at: string;
  user_id: string;
  bot_id: string | null;
};

type OrderRow = {
  id: string;
  store_id: string;
};

type OrderItemRow = {
  order_id: string;
  quantity: number | null;
};

type SystemSettingRow = {
  setting_key: string;
  setting_value: string;
};

type EnrichedStore = {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  created_at: string;
  bot: {
    id: string;
    name: string;
    username: string | null;
    slug: string;
  };
  owner: {
    id: string;
    name: string;
  };
  stats: {
    products: number;
    total_items_sold: number;
  };
};

export class SupabaseQueryBuilder {
  private optimizer = getSupabaseOptimizer();

  async getBotByToken(token: string) {
    return this.optimizer.selectOne<BotRow>(
      'bots',
      'id, user_id, name, status, slug, username',
      [['telegram_token', 'eq', token]],
      { cache: true, cacheTtl: 15000 }
    );
  }

  async getActiveBotByToken(token: string) {
    return this.optimizer.selectOne<BotRow>(
      'bots',
      'id, user_id, name, status, slug, username',
      [
        ['telegram_token', 'eq', token],
        ['status', 'eq', 'active']
      ],
      { cache: true, cacheTtl: 15000 }
    );
  }

  async getUserProfile(userId: string) {
    const result = await this.optimizer.selectOne<ProfileRow>(
      'profiles',
      'id, user_id, email, full_name, subscription_plan, subscription_status, subscription_expires_at, balance',
      [['user_id', 'eq', userId]],
      { cache: true, cacheTtl: 300000 }
    );

    if (result.error) {
      logger.error('[QueryBuilder] Failed to get profile:', result.error);
      return { data: null, error: result.error };
    }

    return result;
  }

  async getUserSubscription(userId: string) {
    const result = await this.optimizer.selectOne(
      'user_subscriptions',
      'id, user_id, plan_id, status, is_trial, trial_started_at, trial_ends_at, current_period_end',
      [['user_id', 'eq', userId]],
      { cache: true, cacheTtl: 300000 }
    );

    return result;
  }

  async getUserBots(userId: string, limit: number = 50, _offset: number = 0) {
    const result = await this.optimizer.select(
      'bots',
      'id, name, username, status, created_at',
      [['user_id', 'eq', userId]],
      { cache: true, cacheTtl: 60000, limit }
    );

    return result;
  }

  async getSubscriptionPlans() {
    const result = await this.optimizer.select(
      'subscription_plans',
      'id, name, slug, price, billing_cycle, features, limits, is_active',
      [['is_active', 'eq', true]],
      { cache: true, cacheTtl: 3600000 }
    );

    return result;
  }

  async getOrders(
    filters: QueryFilter[],
    limit: number = 50
  ) {
    const result = await this.optimizer.select(
      'orders',
      'id, status, payment_status, total_amount, created_at',
      filters,
      { cache: false, limit }
    );

    return result;
  }

  async getTransactions(
    userId: string,
    limit: number = 50
  ) {
    const result = await this.optimizer.select(
      'customer_balance_transactions',
      'id, type, amount, description, created_at, reference_type',
      [['customer_id', 'eq', userId]],
      { cache: false, limit }
    );

    return result;
  }

  async getActivityLogs(
    userId: string,
    limit: number = 100
  ) {
    const result = await this.optimizer.select(
      'activity_logs',
      'id, action, description, created_at, metadata',
      [['user_id', 'eq', userId]],
      { cache: false, limit }
    );

    return result;
  }

  async getSystemSetting(key: string) {
    const result = await this.optimizer.selectOne<SystemSettingRow>(
      'system_settings',
      'setting_key, setting_value',
      [['setting_key', 'eq', key]],
      { cache: true, cacheTtl: 600000 }
    );

    return result.data?.setting_value || null;
  }

  async getSystemSettings(keys: string[]) {
    if (!keys.length) {
      return new Map<string, string>();
    }

    const result = await this.optimizer.select<SystemSettingRow>(
      'system_settings',
      'setting_key, setting_value',
      [['setting_key', 'in', keys]],
      { cache: true, cacheTtl: 600000 }
    );

    const map = new Map<string, string>();
    result.data?.forEach((setting) => {
      map.set(setting.setting_key, setting.setting_value);
    });

    return map;
  }

  async updateProfile(userId: string, updates: Record<string, unknown>) {
    try {
      const supabase = createServiceRoleSupabase();
      const { data, error } = await supabase
        .from('profiles')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .select()
        .single();

      if (error) {
        logger.error('[QueryBuilder] Failed to update profile:', error);
        return { data: null, error: error.message };
      }

      this.optimizer.invalidateCache('select:profiles:');

      return { data, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('[QueryBuilder] Update profile exception:', msg);
      return { data: null, error: msg };
    }
  }

  async batchInsertOrders(orders: unknown[]) {
    return this.optimizer.batchInsert('orders', orders);
  }

  async batchUpdateOrders(updates: Array<{ id: unknown; data: unknown }>) {
    return this.optimizer.batchUpdate('orders', updates);
  }

  async getStoresWithDetails(storeIds: string[]) {
    try {
      const supabase = createServiceRoleSupabase();

      if (storeIds.length === 0) {
        return { data: [], error: null };
      }

      logger.dev('[QueryBuilder] Fetching details for', storeIds.length, 'stores');

      const { data: stores, error: storesError } = await supabase
        .from('stores')
        .select('id, name, description, logo_url, created_at, user_id, bot_id')
        .in('id', storeIds)
        .eq('status', 'active');

      if (storesError) {
        return { data: null, error: storesError.message };
      }

      const typedStores = ((stores || []) as StoreRow[]).filter((store) => Boolean(store.id));

      if (typedStores.length === 0) {
        return { data: [], error: null };
      }

      const botIds = typedStores
        .map((store) => store.bot_id)
        .filter((botId): botId is string => typeof botId === 'string' && botId.length > 0);

      const ownerIds = typedStores
        .map((store) => store.user_id)
        .filter((ownerId) => ownerId.length > 0);

      const [botsResult, profilesResult, productsResult, ordersResult] = await Promise.all([
        supabase
          .from('bots')
          .select('id, name, username, slug, status')
          .in('id', botIds)
          .eq('status', 'active'),
        supabase
          .from('profiles')
          .select('id, user_id, full_name, email')
          .in('user_id', ownerIds),
        supabase
          .from('products')
          .select('store_id')
          .in('store_id', storeIds)
          .eq('status', 'active'),
        supabase
          .from('orders')
          .select('id, store_id')
          .in('store_id', storeIds)
          .eq('status', 'delivered')
      ]);

      if (botsResult.error) {
        return { data: null, error: botsResult.error.message };
      }

      if (profilesResult.error) {
        return { data: null, error: profilesResult.error.message };
      }

      if (productsResult.error) {
        return { data: null, error: productsResult.error.message };
      }

      if (ordersResult.error) {
        return { data: null, error: ordersResult.error.message };
      }

      const botsMap = new Map<string, BotRow>();
      ((botsResult.data || []) as BotRow[]).forEach((bot) => {
        botsMap.set(bot.id, bot);
      });

      const profilesMap = new Map<string, ProfileRow>();
      ((profilesResult.data || []) as ProfileRow[]).forEach((profile) => {
        profilesMap.set(profile.user_id, profile);
      });

      const productCountMap = new Map<string, number>();
      ((productsResult.data || []) as Array<{ store_id: string }>).forEach((product) => {
        const current = productCountMap.get(product.store_id) || 0;
        productCountMap.set(product.store_id, current + 1);
      });

      const deliveredOrders = (ordersResult.data || []) as OrderRow[];
      const orderIds = deliveredOrders.map((order) => order.id);
      const orderToStoreMap = new Map<string, string>();
      deliveredOrders.forEach((order) => {
        orderToStoreMap.set(order.id, order.store_id);
      });

      const orderItemsData = orderIds.length > 0
        ? (await supabase.from('order_items').select('order_id, quantity').in('order_id', orderIds)).data
        : [];

      const typedOrderItems = (orderItemsData || []) as OrderItemRow[];

      const itemsSoldMap = new Map<string, number>();
      typedOrderItems.forEach((item) => {
        const storeId = orderToStoreMap.get(item.order_id);
        if (!storeId) {
          return;
        }

        const qty = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1;
        const current = itemsSoldMap.get(storeId) || 0;
        itemsSoldMap.set(storeId, current + qty);
      });

      const enrichedStores: EnrichedStore[] = typedStores.flatMap((store) => {
        const storeId = store.id;
        const botId = store.bot_id;
        const userId = store.user_id;

        if (!botId) {
          return [];
        }

        const bot = botsMap.get(botId);
        const profile = profilesMap.get(userId);

        if (!bot?.slug) {
          return [];
        }

        const ownerNameFromEmail = profile?.email?.split('@')[0];
        const ownerName = profile?.full_name || ownerNameFromEmail || 'Pemilik Toko';

        return {
          id: storeId,
          name: store.name,
          description: store.description,
          logo_url: store.logo_url,
          created_at: store.created_at,
          bot: {
            id: bot.id,
            name: bot.name,
            username: bot.username || null,
            slug: bot.slug
          },
          owner: {
            id: profile?.id || storeId,
            name: ownerName
          },
          stats: {
            products: productCountMap.get(storeId) || 0,
            total_items_sold: itemsSoldMap.get(storeId) || 0
          }
        };
      });

      logger.dev('[QueryBuilder] Enriched', enrichedStores.length, 'stores with details');
      return { data: enrichedStores, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('[QueryBuilder] Error fetching stores with details:', msg);
      return { data: null, error: msg };
    }
  }

  async getRecentPendingGatewayOrders(sinceIso: string, limit: number = 1000) {
    const result = await this.optimizer.select<Record<string, unknown>>(
      'orders',
      '*',
      [
        ['payment_status', 'eq', 'pending'],
        ['created_at', 'gte', sinceIso]
      ],
      { cache: false, limit }
    );

    if (result.error || !result.data) {
      return { data: null, error: result.error || 'Failed to fetch pending orders' };
    }

    const filtered = result.data.filter((row) => {
      const metadata = (row.metadata || {}) as Record<string, unknown>;
      const gateway = String(metadata.gateway || '').toLowerCase();
      const paymentMethod = String(row.payment_method || '').toLowerCase();
      return gateway === 'sekalipay' || gateway === 'sakurupiah' || paymentMethod.includes('qris');
    });

    return { data: filtered, error: null };
  }

  getStats() {
    return this.optimizer.getStats();
  }

  clearCache() {
    this.optimizer.clear();
  }
}

let queryBuilder: SupabaseQueryBuilder | null = null;

export function initSupabaseQueryBuilder(): SupabaseQueryBuilder {
  if (!queryBuilder) {
    const supabase = createServiceRoleSupabase();
    initSupabaseOptimizer(supabase);
    queryBuilder = new SupabaseQueryBuilder();
  }
  return queryBuilder;
}

export function getSupabaseQueryBuilder(): SupabaseQueryBuilder {
  if (!queryBuilder) {
    return initSupabaseQueryBuilder();
  }
  return queryBuilder;
}
