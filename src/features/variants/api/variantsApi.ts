import { apiInstance } from '@/lib/axios';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import {
  CreateVariantParams,
  DigitalProduct,
  GetVariantsParams,
  GetVariantsResponse,
  Store,
  UpdateVariantParams,
} from '../types';

type ApiMutationResponse = {
  success?: boolean;
  message?: string;
};

type DigitalProductRow = {
  id: string;
  name: string;
  product_type: 'digital' | 'physical';
  store_id: string;
};

function buildProductsQuery(userId: string) {
  return createClientComponentClient()
    .from('products')
    .select('id, name, product_type, store_id, stores!inner(user_id)')
    .eq('stores.user_id', userId)
    .eq('product_type', 'digital');
}

function parseDigitalProducts(data: DigitalProductRow[] | null): DigitalProduct[] {
  return data ?? [];
}

export async function getVariants(params: GetVariantsParams): Promise<GetVariantsResponse> {
  const { data } = await apiInstance.get<GetVariantsResponse>('/api/variants', {
    params,
  });
  return data;
}

export async function fetchUserStores(userId: string): Promise<Store[]> {
  const supabase = createClientComponentClient();
  const { data, error } = await supabase
    .from('stores')
    .select('id, name')
    .eq('user_id', userId)
    .order('name');

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function fetchDigitalProducts(userId: string, storeId?: string): Promise<DigitalProduct[]> {
  let query = buildProductsQuery(userId);

  if (storeId && storeId !== 'all') {
    query = query.eq('store_id', storeId);
  }

  const { data, error } = await query.order('name');

  if (error) {
    throw error;
  }

  return parseDigitalProducts(data as DigitalProductRow[] | null);
}

export async function createVariant(params: CreateVariantParams): Promise<ApiMutationResponse> {
  const { data } = await apiInstance.post<ApiMutationResponse>('/api/variants', params);
  return data;
}

export async function updateVariant(params: UpdateVariantParams): Promise<ApiMutationResponse> {
  const { data } = await apiInstance.put<ApiMutationResponse>('/api/variants', params);
  return data;
}

export async function deleteVariant(id: string): Promise<ApiMutationResponse> {
  const { data } = await apiInstance.delete<ApiMutationResponse>(`/api/variants?id=${id}`);
  return data;
}

export async function toggleVariantStatus(id: string, is_active: boolean): Promise<ApiMutationResponse> {
  const { data } = await apiInstance.patch('/api/variants', {
    id,
    is_active,
  });

  return data;
}
