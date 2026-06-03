import { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabase } from '@/lib/supabase';
import type {
  Store,
  StoreWithDetails,
  StoreListParams,
  StoreListResult,
  StoreCreateData,
  StoreUpdateData,
  StoreProductSearchResult,
  StoreServiceResult
} from './types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

export class StoresService {
  constructor(private supabase: SupabaseClient) { }

  async getStoreDirectory(params: StoreListParams = {}): Promise<StoreServiceResult<StoreListResult>> {
    const page = this.normalizePage(params.page);
    const limit = this.normalizeLimit(params.limit);
    const search = params.search?.trim() || '';

    try {
      let query = this.supabase
        .from('stores')
        .select(`
          id,
          name,
          description,
          logo_url,
          created_at,
          user_id,
          bot_id
        `)
        .eq('status', 'active');

      if (search) {
        query = query.or(this.buildSearchFilter(search, ['name', 'description']));
      }

      const { data: allStores, error } = await query;

      if (error) {
        return this.errorResult(error.message);
      }

      const storesWithDetails = await Promise.all(
        (allStores || []).map(async (store) => this.enrichStoreData(store))
      );

      const validStores = storesWithDetails.filter((store): store is StoreWithDetails => store !== null);
      const sortedStores = this.sortStores(validStores);
      const offset = (page - 1) * limit;
      const paginatedStores = sortedStores.slice(offset, offset + limit);
      const totalCount = sortedStores.length;

      return {
        success: true,
        data: {
          stores: paginatedStores,
          pagination: {
            page,
            limit,
            total: totalCount,
            totalPages: Math.ceil(totalCount / limit),
            hasNext: offset + limit < totalCount,
            hasPrev: page > 1
          }
        }
      };
    } catch {
      return this.errorResult('Failed to fetch stores');
    }
  }

  private async enrichStoreData(store: Omit<Store, 'status'>): Promise<StoreWithDetails | null> {
    try {
      const { data: bot } = await this.supabase
        .from('bots')
        .select('id, name, username, slug, status')
        .eq('id', store.bot_id)
        .eq('status', 'active')
        .single();

      if (!bot || !bot.slug) {
        return null;
      }

      const { data: profile } = await this.supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('user_id', store.user_id)
        .single();

      const { count: productCount } = await this.supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('store_id', store.id)
        .eq('status', 'active');

      const totalItemsSold = await this.getTotalItemsSold(store.id);

      return {
        ...store,
        status: 'active',
        bot: {
          id: bot.id,
          name: bot.name,
          username: bot.username,
          slug: bot.slug
        },
        owner: {
          id: profile?.id || store.user_id,
          name: profile?.full_name || profile?.email?.split('@')[0] || 'Pemilik Toko'
        },
        stats: {
          productCount: productCount || 0,
          recentOrders: totalItemsSold
        }
      };
    } catch {
      return null;
    }
  }

  private async getTotalItemsSold(storeId: string): Promise<number> {
    const { data: orderData } = await this.supabase
      .from('orders')
      .select('id')
      .eq('store_id', storeId)
      .eq('status', 'delivered');

    if (!orderData || orderData.length === 0) {
      return 0;
    }

    const orderIds = orderData.map(o => o.id);
    const { data: itemsData } = await this.supabase
      .from('order_items')
      .select('quantity')
      .in('order_id', orderIds);

    if (!itemsData) {
      return 0;
    }

    return itemsData.reduce((sum, item) => sum + (item.quantity || 1), 0);
  }

  private sortStores(stores: StoreWithDetails[]): StoreWithDetails[] {
    return [...stores].sort((a, b) => {
      const orderDiff = b.stats.recentOrders - a.stats.recentOrders;
      if (orderDiff !== 0) {
        return orderDiff;
      }

      const productDiff = b.stats.productCount - a.stats.productCount;
      if (productDiff !== 0) {
        return productDiff;
      }

      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }

  async getStoreById(storeId: string): Promise<StoreServiceResult<Store>> {
    const { data, error } = await this.supabase
      .from('stores')
      .select('*')
      .eq('id', storeId)
      .single();

    if (error) {
      return this.errorResult(error.message);
    }

    return { success: true, data };
  }

  async getStoresByUserId(userId: string): Promise<StoreServiceResult<Store[]>> {
    const { data, error } = await this.supabase
      .from('stores')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      return this.errorResult(error.message);
    }

    return { success: true, data: data || [] };
  }

  async createStore(storeData: StoreCreateData): Promise<StoreServiceResult<Store>> {
    const { data, error } = await this.supabase
      .from('stores')
      .insert([{
        ...storeData,
        status: 'active'
      }])
      .select()
      .single();

    if (error) {
      return this.errorResult(error.message);
    }

    return { success: true, data };
  }

  async updateStore(
    storeId: string,
    updateData: StoreUpdateData
  ): Promise<StoreServiceResult<Store>> {
    const { data, error } = await this.supabase
      .from('stores')
      .update(updateData)
      .eq('id', storeId)
      .select()
      .single();

    if (error) {
      return this.errorResult(error.message);
    }

    return { success: true, data };
  }

  async searchStoreProducts(
    storeId: string,
    searchTerm: string,
    limit = 20
  ): Promise<StoreServiceResult<StoreProductSearchResult[]>> {
    const normalizedSearchTerm = searchTerm.trim();

    const { data, error } = await this.supabase
      .from('products')
      .select('id, name, description, price, image_url, status')
      .eq('store_id', storeId)
      .eq('status', 'active')
      .or(this.buildSearchFilter(normalizedSearchTerm, ['name', 'description']))
      .limit(this.normalizeLimit(limit));

    if (error) {
      return this.errorResult(error.message);
    }

    return { success: true, data: (data || []) as StoreProductSearchResult[] };
  }

  async getStoreIds(userId: string): Promise<string[]> {
    const result = await this.getStoresByUserId(userId);

    if (!result.success || !result.data) {
      return [];
    }

    return result.data.map((store) => store.id);
  }

  async getStoreBySlug(slug: string): Promise<StoreServiceResult<Store>> {
    const { data, error } = await this.supabase
      .from('stores')
      .select('*')
      .eq('slug', slug)
      .single();

    if (error) {
      return this.errorResult(error.message);
    }

    return { success: true, data };
  }

  async isStoreOwnedByUser(storeId: string, userId: string): Promise<boolean> {
    const { data } = await this.supabase
      .from('stores')
      .select('id')
      .eq('id', storeId)
      .eq('user_id', userId)
      .single();

    return !!data;
  }

  async validateStoreAccess(storeId: string, userId: string): Promise<StoreServiceResult<Store>> {
    const storeResult = await this.getStoreById(storeId);

    if (!storeResult.success || !storeResult.data) {
      return this.errorResult('Store not found');
    }

    if (storeResult.data.user_id !== userId) {
      return this.errorResult('Access denied');
    }

    return { success: true, data: storeResult.data };
  }

  async uploadStoreImage(
    storeId: string,
    file: File
  ): Promise<StoreServiceResult<string>> {
    const fileExt = file.name.split('.').pop();
    const fileName = `${storeId}-${Date.now()}.${fileExt}`;
    const filePath = `stores/${fileName}`;

    const { error: uploadError } = await this.supabase.storage
      .from('stores')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: true
      });

    if (uploadError) {
      return this.errorResult(uploadError.message);
    }

    const { data: { publicUrl } } = this.supabase.storage
      .from('stores')
      .getPublicUrl(filePath);

    await this.supabase
      .from('stores')
      .update({ logo_url: publicUrl })
      .eq('id', storeId);

    return { success: true, data: publicUrl };
  }

  private normalizePage(page?: number): number {
    if (!page || !Number.isFinite(page) || page < 1) {
      return DEFAULT_PAGE;
    }

    return Math.floor(page);
  }

  private normalizeLimit(limit?: number): number {
    if (!limit || !Number.isFinite(limit) || limit < 1) {
      return DEFAULT_LIMIT;
    }

    return Math.min(Math.floor(limit), MAX_LIMIT);
  }

  private buildSearchFilter(searchTerm: string, columns: string[]): string {
    const escaped = this.escapeSearchTerm(searchTerm);
    return columns.map((column) => `${column}.ilike.%${escaped}%`).join(',');
  }

  private escapeSearchTerm(searchTerm: string): string {
    return searchTerm.replaceAll(',', '\\,');
  }

  private errorResult<T>(error: string): StoreServiceResult<T> {
    return { success: false, error };
  }
}

export const storesService = new StoresService(createServiceRoleSupabase());
