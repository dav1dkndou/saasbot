export type StoreStatus = 'active' | 'inactive' | 'suspended';

export interface Store {
  id: string;
  name: string;
  description?: string;
  logo_url?: string;
  status: StoreStatus;
  user_id: string;
  bot_id: string;
  created_at: string;
  updated_at?: string;
}

export interface StoreWithDetails extends Store {
  bot: {
    id: string;
    name: string;
    username: string;
    slug: string;
  };
  owner: {
    id: string;
    name: string;
  };
  stats: {
    productCount: number;
    recentOrders: number;
  };
}

export interface StoreListParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface StoreListResult {
  stores: StoreWithDetails[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface StoreCreateData {
  name: string;
  description?: string;
  logo_url?: string;
  bot_id: string;
  user_id: string;
}

export interface StoreUpdateData {
  name?: string;
  description?: string;
  logo_url?: string;
  status?: Exclude<StoreStatus, 'suspended'>;
}

export interface StoreProductSearchResult {
  id: string;
  name: string;
  description?: string;
  price: number;
  image_url?: string;
  status: 'active';
}

export interface StoreServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}
