export interface VariantProduct {
  name: string;
}

export interface Store {
  id: string;
  name: string;
}

export interface DigitalProduct {
  id: string;
  name: string;
  product_type: 'digital' | 'physical';
  store_id: string;
}

export interface BulkPricingTier {
  min_qty: number;
  price: number;
}

export interface Variant {
  id: string;
  product_id: string;
  name: string;
  description: string | null;
  price: number;
  stock_quantity: number;
  is_active: boolean;
  sort_order: number;
  bulk_pricing: BulkPricingTier[] | null;
  min_order: number;
  created_at: string;
  updated_at: string;
  products?: VariantProduct;
  sold_count?: number;
}

export interface CreateVariantParams {
  product_id: string;
  name: string;
  description?: string;
  price: number;
  sort_order?: number;
  min_order?: number;
  is_active?: boolean;
  bulk_pricing?: BulkPricingTier[];
  telegram_note?: string;
}

export interface UpdateVariantParams extends Partial<CreateVariantParams> {
  id: string;
}

export interface VariantStats {
  totalVariants: number;
  totalStock: number;
  totalSold: number;
  activeVariants: number;
}

export interface GetVariantsParams {
  page?: number;
  limit?: number;
  store_id?: string;
  product_id?: string;
  search?: string;
  _t?: number;
}

export interface GetVariantsResponse {
  data: Variant[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  stats: VariantStats;
}

export const variantQueryKeys = {
  all: ['variants'] as const,
  lists: () => [...variantQueryKeys.all, 'list'] as const,
  list: (params: GetVariantsParams) => [...variantQueryKeys.lists(), params] as const,
  details: () => [...variantQueryKeys.all, 'detail'] as const,
  detail: (id: string) => [...variantQueryKeys.details(), id] as const,
};
