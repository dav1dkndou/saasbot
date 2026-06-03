import { createClientComponentSupabase } from '@/lib/supabase';
import { isOrderDeliverable, isPaymentCompleted } from '@/lib/constants';
import type {
  CreateProductParams,
  Product,
  ProductFilters,
  ProductListResult,
  ProductStats,
  Store,
  UpdateProductParams,
} from '../types';

type OrderItemRow = {
  product_id: string;
  total: number | string | null;
  orders?: OrderRelationRow | OrderRelationRow[] | null;
};

type OrderRelationRow = {
  payment_status: string | null;
  status: string | null;
};

type ProductIdRow = {
  id: string;
};

type ProductCategoryRow = {
  category: string | null;
};

type ProductSalesStats = {
  sales: number;
  revenue: number;
};

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 5;
const ACTIVE_PRODUCT_STATUS = 'active';
const INACTIVE_PRODUCT_STATUS = 'inactive';

const DEFAULT_PRODUCT_STATS: ProductStats = {
  activeProducts: 0,
  totalRevenue: 0,
  totalSales: 0,
};

const DEFAULT_PRODUCT_SALES_STATS: ProductSalesStats = {
  sales: 0,
  revenue: 0,
};

function createSupabaseClient() {
  return createClientComponentSupabase();
}

function ensureNoError(error: { message: string } | null): void {
  if (error) {
    throw new Error(error.message);
  }
}

function resolvePagination(filters: ProductFilters): { page: number; limit: number; offset: number } {
  const page = filters.page || DEFAULT_PAGE;
  const limit = filters.limit || DEFAULT_LIMIT;
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

function buildProductSalesStatsMap(items: OrderItemRow[]): Record<string, ProductSalesStats> {
  return items.reduce<Record<string, ProductSalesStats>>((accumulator, item) => {
    const order = toOrderRelation(item.orders);
    if (!isSuccessfulOrder(order)) {
      return accumulator;
    }

    if (!accumulator[item.product_id]) {
      accumulator[item.product_id] = { ...DEFAULT_PRODUCT_SALES_STATS };
    }

    accumulator[item.product_id].sales += 1;
    accumulator[item.product_id].revenue += Number(item.total || 0);
    return accumulator;
  }, {});
}

function toOrderRelation(
  relation: OrderItemRow['orders'],
): OrderRelationRow | null {
  if (Array.isArray(relation)) {
    return relation[0] ?? null;
  }

  return relation ?? null;
}

function isSuccessfulOrder(order: OrderRelationRow | null): boolean {
  if (!order) {
    return false;
  }

  const paymentStatus = String(order.payment_status || '').toLowerCase();
  const orderStatus = String(order.status || '').toLowerCase();

  return isPaymentCompleted(paymentStatus) || isOrderDeliverable(orderStatus);
}

function mergeProductsWithSalesStats(products: Product[], statsMap: Record<string, ProductSalesStats>): Product[] {
  return products.map((product) => {
    const stats = statsMap[product.id] || DEFAULT_PRODUCT_SALES_STATS;
    return {
      ...product,
      sales: stats.sales,
      revenue: stats.revenue,
    };
  });
}

function extractSortedCategories(rows: ProductCategoryRow[]): string[] {
  const uniqueCategories = Array.from(new Set(rows.map((item) => item.category).filter(Boolean))) as string[];
  return uniqueCategories.sort();
}

function resolveNextStatus(currentStatus: Product['status']): Product['status'] {
  return currentStatus === ACTIVE_PRODUCT_STATUS ? INACTIVE_PRODUCT_STATUS : ACTIVE_PRODUCT_STATUS;
}

export async function fetchStores(userId: string): Promise<Store[]> {
  const supabase = createSupabaseClient();

  const { data, error } = await supabase
    .from('stores')
    .select('id, name, description, status')
    .eq('user_id', userId)
    .eq('status', ACTIVE_PRODUCT_STATUS);

  ensureNoError(error);
  return data || [];
}

export async function fetchProducts(
  userId: string,
  filters: ProductFilters
): Promise<ProductListResult> {
  const supabase = createSupabaseClient();
  const { limit, offset } = resolvePagination(filters);

  let query = supabase
    .from('products')
    .select(
      `
      *,
      stores!inner(user_id, name)
    `,
      { count: 'exact' }
    )
    .eq('stores.user_id', userId);

  if (filters.search) {
    const sanitizedSearch = filters.search.trim();
    if (sanitizedSearch) {
      query = query.or(`name.ilike.%${sanitizedSearch}%,description.ilike.%${sanitizedSearch}%`);
    }
  }

  if (filters.category && filters.category !== 'all') {
    query = query.eq('category', filters.category);
  }

  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }

  query = query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  const { data: productsData, error: productsError, count } = await query;

  ensureNoError(productsError);

  if (!productsData || productsData.length === 0) {
    return { products: [], total: count || 0 };
  }

  const productIds = productsData.map((product) => product.id);

  const { data: allOrderItems } = await supabase
    .from('order_items')
    .select(
      `
      product_id,
      total,
      orders!inner(payment_status, status)
    `,
    )
    .in('product_id', productIds);

  const statsMap = buildProductSalesStatsMap((allOrderItems || []) as OrderItemRow[]);
  const productsWithStats = mergeProductsWithSalesStats(productsData as Product[], statsMap);

  return {
    products: productsWithStats,
    total: count || 0,
  };
}

export async function fetchProductStats(userId: string): Promise<ProductStats> {
  const supabase = createSupabaseClient();

  const { count: activeCount } = await supabase
    .from('products')
    .select('*, stores!inner(user_id)', { count: 'exact', head: true })
    .eq('stores.user_id', userId)
    .eq('status', ACTIVE_PRODUCT_STATUS);

  const { data: allProducts } = await supabase
    .from('products')
    .select('id, stores!inner(user_id)')
    .eq('stores.user_id', userId);

  if (!allProducts || allProducts.length === 0) {
    return DEFAULT_PRODUCT_STATS;
  }

  const allProductIds = (allProducts as ProductIdRow[]).map((product) => product.id);

  const { data: allOrderItems } = await supabase
    .from('order_items')
    .select(
      `
      product_id,
      total,
      orders!inner(payment_status, status)
    `,
    )
    .in('product_id', allProductIds);

  const orderItems = (allOrderItems || []) as OrderItemRow[];
  const successfulOrderItems = orderItems.filter((item) => isSuccessfulOrder(toOrderRelation(item.orders)));
  const totalRevenue = successfulOrderItems.reduce((sum, item) => sum + Number(item.total || 0), 0);
  const totalSales = successfulOrderItems.length;

  return {
    activeProducts: activeCount || 0,
    totalRevenue,
    totalSales,
  };
}

export async function fetchCategories(userId: string): Promise<string[]> {
  const supabase = createSupabaseClient();

  const { data, error } = await supabase
    .from('products')
    .select('category, stores!inner(user_id)')
    .eq('stores.user_id', userId)
    .not('category', 'is', null);

  ensureNoError(error);

  return extractSortedCategories((data || []) as ProductCategoryRow[]);
}

export async function toggleProductStatus(
  productId: string,
  currentStatus: 'active' | 'inactive' | 'out_of_stock'
): Promise<void> {
  const supabase = createSupabaseClient();
  const newStatus = resolveNextStatus(currentStatus);

  const { error } = await supabase
    .from('products')
    .update({
      status: newStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', productId);

  ensureNoError(error);
}

export async function deleteProduct(productId: string): Promise<void> {
  const supabase = createSupabaseClient();

  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', productId);

  ensureNoError(error);
}

export async function createProduct(params: CreateProductParams): Promise<Product> {
  const supabase = createSupabaseClient();

  const { data, error } = await supabase
    .from('products')
    .insert([
      {
        store_id: params.store_id,
        name: params.name,
        description: params.description || null,
        price: params.price || 0,
        stock: params.stock || 0,
        category: params.category || null,
        image_url: params.image_url || null,
        status: params.status || 'active',
        sku: params.sku || null,
        product_type: params.product_type || 'physical',
        metadata: params.metadata || {},
      },
    ])
    .select()
    .single();

  ensureNoError(error);
  return data;
}

export async function updateProduct(params: UpdateProductParams): Promise<void> {
  const supabase = createSupabaseClient();

  const { error } = await supabase
    .from('products')
    .update({
      name: params.name,
      description: params.description,
      price: params.price,
      stock: params.stock,
      category: params.category,
      image_url: params.image_url,
      status: params.status,
      sku: params.sku,
      product_type: params.product_type,
      metadata: params.metadata || {},
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.id);

  ensureNoError(error);
}
