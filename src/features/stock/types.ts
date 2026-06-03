export type StockStatus = 'available' | 'used' | 'reserved' | 'expired';
export type StockSortBy =
  | 'email'
  | 'status'
  | 'expired_date'
  | 'created_at'
  | 'used_at'
  | 'product'
  | 'variant';
export type SortOrder = 'asc' | 'desc';

export interface Account {
  id: string;
  product_id: string;
  variant_id: string | null;
  email: string;
  password: string;
  status: StockStatus;
  expired_date: string | null;
  created_at: string;
  used_at: string | null;
  order_id: string | null;
  products?: { id: string; name: string };
  product_variants?: { id: string; name: string } | null;
}

export interface StockStats {
  total: number;
  available: number;
  used: number;
  reserved: number;
  expired: number;
}

export interface StockPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface GetStockParams {
  page?: number;
  limit?: number;
  store_id?: string;
  product_id?: string;
  variant_id?: string;
  status?: string;
  search?: string;
  sort_by?: StockSortBy;
  sort_order?: SortOrder;
}

export interface GetStockResponse {
  success: boolean;
  data: Account[];
  pagination: StockPagination;
  stats: StockStats;
  error?: string;
}

export interface ImportStockParams {
  variant_id: string;
  accounts: Array<{ email: string; password: string }>;
  expired_date?: string | null;
  note?: string | null;
}

export interface ImportStockResponse {
  success: boolean;
  data: {
    imported: number;
  };
  error?: string;
}

export interface UpdateStockParams {
  id: string;
  email: string;
  password: string | null;
  status: StockStatus;
  expired_date: string | null;
}

export interface UpdateStockResponse {
  success: boolean;
  data?: Account;
  error?: string;
}

export interface DeleteStockResponse {
  success: boolean;
  deleted?: number;
  error?: string;
}

export interface BulkStatusParams {
  account_ids: string[];
  status: Extract<StockStatus, 'used' | 'reserved'>;
}

export interface BulkStatusResponse {
  success: boolean;
  updated?: number;
  error?: string;
}

export const stockQueryKeys = {
  all: ['stock'] as const,
  list: (params: GetStockParams) => [...stockQueryKeys.all, 'list', params] as const,
  detail: (id: string) => [...stockQueryKeys.all, 'detail', id] as const,
  stats: () => [...stockQueryKeys.all, 'stats'] as const
};
