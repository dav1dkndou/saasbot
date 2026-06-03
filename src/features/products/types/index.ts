export type ProductStatus = 'active' | 'inactive' | 'out_of_stock';
export type ProductType = 'physical' | 'digital';
export type StoreStatus = 'active' | 'inactive' | 'suspended';

export interface Product {
  id: string;
  store_id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  category: string | null;
  image_url: string | null;
  status: ProductStatus;
  sku: string | null;
  product_type: ProductType;
  available_accounts: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  sales?: number;
  revenue?: number;
  variant_count?: number;
}

export interface Store {
  id: string;
  name: string;
  description: string | null;
  status: StoreStatus;
}

export interface ProductStats {
  activeProducts: number;
  totalRevenue: number;
  totalSales: number;
}

export interface ProductFilters {
  search?: string;
  category?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export interface ProductListResult {
  products: Product[];
  total: number;
}

export interface CreateProductParams {
  store_id: string;
  name: string;
  description?: string | null;
  price: number;
  stock: number;
  category?: string | null;
  image_url?: string | null;
  status?: ProductStatus;
  sku?: string | null;
  product_type?: ProductType;
  metadata?: Record<string, unknown>;
}

export interface UpdateProductParams {
  id: string;
  name?: string;
  description?: string | null;
  price?: number;
  stock?: number;
  category?: string | null;
  image_url?: string | null;
  status?: ProductStatus;
  sku?: string | null;
  product_type?: ProductType;
  metadata?: Record<string, unknown>;
}

export interface ToggleProductStatusParams {
  productId: string;
  currentStatus: ProductStatus;
}
