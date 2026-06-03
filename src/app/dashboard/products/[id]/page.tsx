'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import { ArrowLeft, Package, DollarSign, Eye, EyeOff, Edit3, Trash2, Store, Calendar, TrendingUp, Users, Star, Loader2, Download, Copy, ExternalLink, HardDrive } from 'lucide-react';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import { createClientComponentSupabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { getSessionCached } from '@/lib/session-cache';
import { isOrderDeliverable, isPaymentCompleted } from '@/lib/constants';

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  image_url?: string;
  status: 'active' | 'inactive';
  product_type: 'digital' | 'physical';
  store_id: string;
  created_at: string;
  updated_at: string;
  stores: {
    name: string;
    user_id: string;
  };
}

interface ProductStats {
  totalSales: number;
  totalRevenue: number;
  totalCustomers: number;
  averageRating: number;
}

interface RecentOrder {
  id: string;
  customer_name: string;
  customer_telegram_id: number;
  quantity: number;
  total: number;
  payment_status: string;
  created_at: string;
}

interface CustomerAnalytics {
  topCustomers: Array<{
    customer_telegram_id: number;
    customer_name: string;
    total_orders: number;
    total_spent: number;
  }>;
  monthlyTrend: Array<{
    month: string;
    orders: number;
    revenue: number;
  }>;
}

interface OrderRelation {
  id?: string | null;
  user_name?: string | null;
  telegram_user_id?: number | null;
  payment_status?: string | null;
  status?: string | null;
  created_at?: string | null;
}

interface ProductOrderItemRow {
  id?: string | null;
  quantity?: number | null;
  total?: number | string | null;
  created_at?: string | null;
  order_id?: string | null;
  orders?: OrderRelation | OrderRelation[] | null;
}

type ProductDetailSnapshot = {
  product: Product;
  stats: ProductStats;
  recentOrders: RecentOrder[];
  customerAnalytics: CustomerAnalytics;
  fetchedAt: number;
};

const PRODUCT_DETAIL_CACHE_TTL_MS = 90_000;

const productDetailCache = new Map<string, ProductDetailSnapshot>();
const productDetailPendingPromise = new Map<string, Promise<ProductDetailSnapshot>>();

const isCacheFresh = (fetchedAt: number, ttlMs: number) => Date.now() - fetchedAt < ttlMs;

const toOrderRelation = (value: ProductOrderItemRow['orders']): OrderRelation | null => {
  if (Array.isArray(value)) {
    return value[0] || null;
  }

  return value || null;
};

const toNumber = (value: number | string | null | undefined) => Number(value || 0);

const isSuccessfulOrder = (relation: OrderRelation | null): boolean => {
  if (!relation) {
    return false;
  }

  const paymentStatus = String(relation.payment_status || '').toLowerCase();
  const orderStatus = String(relation.status || '').toLowerCase();

  return isPaymentCompleted(paymentStatus) || isOrderDeliverable(orderStatus);
};

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const productId = params.id as string;
  const supabase = useMemo(() => createClientComponentSupabase(), []);

  const [product, setProduct] = useState<Product | null>(null);
  const [stats, setStats] = useState<ProductStats>({
    totalSales: 0,
    totalRevenue: 0,
    totalCustomers: 0,
    averageRating: 0
  });
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [customerAnalytics, setCustomerAnalytics] = useState<CustomerAnalytics>({
    topCustomers: [],
    monthlyTrend: []
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProductDetail = useCallback(async () => {
    try {
      setIsLoading(true);
      const { session } = await getSessionCached();
      const user = session?.user;
      if (!user) throw new Error('User tidak terautentikasi');

      const cacheKey = `${user.id}:${productId}`;
      const cachedData = productDetailCache.get(cacheKey);
      if (cachedData && isCacheFresh(cachedData.fetchedAt, PRODUCT_DETAIL_CACHE_TTL_MS)) {
        setProduct(cachedData.product);
        setStats(cachedData.stats);
        setRecentOrders(cachedData.recentOrders);
        setCustomerAnalytics(cachedData.customerAnalytics);
        setError(null);
        return;
      }

      if (!productDetailPendingPromise.has(cacheKey)) {
        productDetailPendingPromise.set(
          cacheKey,
          (async () => {
            const { data: productData, error: productError } = await supabase
              .from('products')
              .select(
                `
                *,
                stores!inner(name, user_id)
              `,
              )
              .eq('id', productId)
              .eq('stores.user_id', user.id)
              .single();

            if (productError) throw productError;
            if (!productData) throw new Error('Product tidak ditemukan');

            const { data: orderItemsData } = await supabase
              .from('order_items')
              .select(
                `
                id,
                quantity,
                total,
                created_at,
                order_id,
                orders!inner(
                  id,
                  user_name,
                  telegram_user_id,
                  payment_status,
                  status,
                  created_at
                )
              `,
              )
              .eq('product_id', productId)
              .order('created_at', { ascending: false });

            const orderItems = (orderItemsData || []) as ProductOrderItemRow[];

            const successfulOrderItems = orderItems.filter((item) => isSuccessfulOrder(toOrderRelation(item.orders)));

            const totalSales = successfulOrderItems.length;
            const totalRevenue = successfulOrderItems.reduce((sum, item) => sum + toNumber(item.total), 0);

            const customerIds = new Set<number>();
            successfulOrderItems.forEach((item) => {
              const relation = toOrderRelation(item.orders);
              if (relation?.telegram_user_id) {
                customerIds.add(relation.telegram_user_id);
              }
            });

            const ordersWithStatus = orderItems
              .map((item) => toOrderRelation(item.orders))
              .filter((relation): relation is OrderRelation => Boolean(relation));

            let averageRating = 0;
            if (ordersWithStatus.length > 0) {
              const completedOrders = ordersWithStatus.filter(
                (order) => order.payment_status === 'paid' && order.status === 'completed',
              ).length;
              const completionRate = completedOrders / ordersWithStatus.length;

              if (completionRate >= 1.0) averageRating = 5.0;
              else if (completionRate >= 0.9) averageRating = 4.5;
              else if (completionRate >= 0.8) averageRating = 4.0;
              else if (completionRate >= 0.7) averageRating = 3.5;
              else if (completionRate >= 0.6) averageRating = 3.0;
              else averageRating = Math.max(1.0, completionRate * 5);
            }

            const statsSnapshot: ProductStats = {
              totalSales,
              totalRevenue,
              totalCustomers: customerIds.size,
              averageRating,
            };

            const recentOrdersSnapshot: RecentOrder[] = orderItems.slice(0, 10).map((item) => {
              const relation = toOrderRelation(item.orders);
              const customerTelegramId = relation?.telegram_user_id || 0;

              return {
                id: relation?.id || '',
                customer_name: relation?.user_name || `User ${customerTelegramId || 'Unknown'}`,
                customer_telegram_id: customerTelegramId,
                quantity: item.quantity || 0,
                total: toNumber(item.total),
                payment_status: relation?.payment_status || 'pending',
                created_at: relation?.created_at || item.created_at || new Date().toISOString(),
              };
            });

            const customerMap = new Map<
              number,
              {
                customer_name: string;
                total_orders: number;
                total_spent: number;
              }
            >();

            successfulOrderItems.forEach((item) => {
              const relation = toOrderRelation(item.orders);
              const customerId = relation?.telegram_user_id;
              if (!customerId) {
                return;
              }

              const existing = customerMap.get(customerId) || {
                customer_name: relation.user_name || `User ${customerId}`,
                total_orders: 0,
                total_spent: 0,
              };

              existing.total_orders += 1;
              existing.total_spent += toNumber(item.total);
              customerMap.set(customerId, existing);
            });

            const customerAnalyticsSnapshot: CustomerAnalytics = {
              topCustomers: Array.from(customerMap.entries())
                .map(([customer_telegram_id, data]) => ({
                  customer_telegram_id,
                  ...data,
                }))
                .sort((a, b) => b.total_spent - a.total_spent)
                .slice(0, 5),
              monthlyTrend: [],
            };

            const snapshot: ProductDetailSnapshot = {
              product: productData as Product,
              stats: statsSnapshot,
              recentOrders: recentOrdersSnapshot,
              customerAnalytics: customerAnalyticsSnapshot,
              fetchedAt: Date.now(),
            };

            productDetailCache.set(cacheKey, snapshot);
            return snapshot;
          })().finally(() => {
            productDetailPendingPromise.delete(cacheKey);
          }),
        );
      }

      const snapshot = await productDetailPendingPromise.get(cacheKey);
      if (!snapshot) {
        throw new Error('Gagal memuat detail produk');
      }

      setProduct(snapshot.product);
      setStats(snapshot.stats);
      setRecentOrders(snapshot.recentOrders);
      setCustomerAnalytics(snapshot.customerAnalytics);
      setError(null);
    } catch (err) {
      console.error('Error fetching product detail:', err);
      setError(err instanceof Error ? err.message : 'Gagal memuat detail produk');
    } finally {
      setIsLoading(false);
    }
  }, [productId, supabase]);

  useEffect(() => {
    if (productId) {
      void fetchProductDetail();
    }
  }, [fetchProductDetail, productId]);

  const toggleProductStatus = async () => {
    if (!product) return;

    try {
      const newStatus = product.status === 'active' ? 'inactive' : 'active';

      const { error } = await supabase.from('products').update({ status: newStatus }).eq('id', product.id);

      if (error) throw error;

      setProduct({ ...product, status: newStatus });
      const { session } = await getSessionCached();
      const cacheKey = session?.user?.id ? `${session.user.id}:${product.id}` : null;
      if (cacheKey) {
        const snapshot = productDetailCache.get(cacheKey);
        if (snapshot) {
          productDetailCache.set(cacheKey, {
            ...snapshot,
            product: {
              ...snapshot.product,
              status: newStatus,
            },
            fetchedAt: Date.now(),
          });
        }
      }
      toast.success(`Produk berhasil ${newStatus === 'active' ? 'diaktifkan' : 'dinonaktifkan'}`);
    } catch (err) {
      console.error('Error updating product status:', err);
      toast.error('Gagal mengubah status produk');
    }
  };

  const deleteProduct = async () => {
    if (!product) return;

    if (!confirm('Apakah Anda yakin ingin menghapus produk ini?')) return;

    try {
      const { error } = await supabase.from('products').delete().eq('id', product.id);

      if (error) throw error;

      const cacheSuffix = `:${product.id}`;
      Array.from(productDetailCache.keys()).forEach((key) => {
        if (key.endsWith(cacheSuffix)) {
          productDetailCache.delete(key);
        }
      });

      toast.success('Produk berhasil dihapus');
      router.push('/dashboard/products');
    } catch (err) {
      console.error('Error deleting product:', err);
      toast.error('Gagal menghapus produk');
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <div className="flex items-center gap-3 text-white">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span>Memuat detail produk...</span>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="p-6">
        <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
          <h3 className="text-red-400 font-medium mb-2">Error</h3>
          <p className="text-white/70">{error || 'Produk tidak ditemukan'}</p>
          <button type="button" onClick={() => router.push('/dashboard/products')} className="mt-4 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors">
            Kembali ke Products
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => router.push('/dashboard/products')} className="p-2 bg-slate-700/50 hover:bg-slate-600/50 text-white rounded-lg transition-colors" title="Kembali ke Products">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-white">Detail Produk</h1>
            <p className="text-white/70">Kelola dan pantau performa produk Anda</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={toggleProductStatus} className={`px-4 py-2 rounded-lg font-medium text-sm transition-all duration-300 ${product.status === 'active' ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400' : 'bg-green-500/20 hover:bg-green-500/30 text-green-400'}`}>
            {product.status === 'active' ? (
              <>
                <EyeOff className="w-4 h-4 inline mr-2" />
                Nonaktifkan
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 inline mr-2" />
                Aktifkan
              </>
            )}
          </button>

          <button type="button" onClick={() => router.push(`/dashboard/products/edit/${product.id}`)} className="px-4 py-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg font-medium text-sm transition-all duration-300">
            <Edit3 className="w-4 h-4 inline mr-2" />
            Edit
          </button>

          <button type="button" onClick={deleteProduct} className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg font-medium text-sm transition-all duration-300">
            <Trash2 className="w-4 h-4 inline mr-2" />
            Hapus
          </button>
        </div>
      </div>

      {/* Product Info Card */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Product Image */}
          <div className="lg:w-1/3">
            <div className="aspect-square bg-slate-800/50 rounded-xl flex items-center justify-center border border-slate-600/30">{product.image_url ? <Image src={product.image_url} alt={product.name} width={300} height={300} className="w-full h-full object-contain rounded-xl" /> : <Package className="w-24 h-24 text-white/30" />}</div>
          </div>

          {/* Product Details */}
          <div className="lg:w-2/3 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-2xl font-bold text-white mb-2">{product.name}</h2>
                <div className="flex items-center gap-4 text-sm text-white/70">
                  <div className="flex items-center gap-1">
                    <Store className="w-4 h-4" />
                    <span>{product.stores.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Calendar className="w-4 h-4" />
                    <span>Dibuat {new Date(product.created_at).toLocaleDateString('id-ID')}</span>
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-3xl font-bold text-white">{formatCurrency(product.price)}</div>
                <div className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${product.status === 'active' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                  {product.status === 'active' ? (
                    <>
                      <Eye className="w-3 h-3" />
                      Aktif
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3 h-3" />
                      Nonaktif
                    </>
                  )}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-white font-medium mb-2">Deskripsi</h3>
              <p className="text-white/70 leading-relaxed">{product.description || 'Tidak ada deskripsi'}</p>
            </div>

            <div className="flex items-center gap-4">
              <div className={`px-3 py-1 rounded-full text-xs font-medium ${product.product_type === 'digital' ? 'bg-purple-500/20 text-purple-400' : 'bg-blue-500/20 text-blue-400'}`}>
                {product.product_type === 'digital' ? (
                  <span className="inline-flex items-center gap-1">
                    <HardDrive className="w-3 h-3 text-blue-400" />
                    Digital
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Package className="w-3 h-3 text-orange-400" />
                    Physical
                  </span>
                )}{' '}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-green-500/20 rounded-xl">
              <TrendingUp className="w-6 h-6 text-green-400" />
            </div>
            <span className="text-xs text-white/50">Total</span>
          </div>
          <div className="text-2xl font-bold text-white mb-1">{formatNumber(stats.totalSales)}</div>
          <div className="text-sm text-white/70">Penjualan</div>
        </div>

        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-blue-500/20 rounded-xl">
              <DollarSign className="w-6 h-6 text-blue-400" />
            </div>
            <span className="text-xs text-white/50">Total</span>
          </div>
          <div className="text-2xl font-bold text-white mb-1">{formatCurrency(stats.totalRevenue)}</div>
          <div className="text-sm text-white/70">Revenue</div>
        </div>

        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-purple-500/20 rounded-xl">
              <Users className="w-6 h-6 text-purple-400" />
            </div>
            <span className="text-xs text-white/50">Unique</span>
          </div>
          <div className="text-2xl font-bold text-white mb-1">{formatNumber(stats.totalCustomers)}</div>
          <div className="text-sm text-white/70">Customers</div>
        </div>

        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-yellow-500/20 rounded-xl">
              <Star className="w-6 h-6 text-yellow-400" />
            </div>
            <span className="text-xs text-white/50">Avg</span>
          </div>
          <div className="text-2xl font-bold text-white mb-1">{stats.averageRating.toFixed(1)}</div>
          <div className="text-sm text-white/70">Rating</div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
        <h3 className="text-xl font-bold text-white mb-4">Recent Orders</h3>
        {recentOrders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-600/50">
                  <th className="text-left text-white/70 font-medium py-2">Customer</th>
                  <th className="text-left text-white/70 font-medium py-2">Quantity</th>
                  <th className="text-left text-white/70 font-medium py-2">Total</th>
                  <th className="text-left text-white/70 font-medium py-2">Status</th>
                  <th className="text-left text-white/70 font-medium py-2">Date</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map(order => (
                  <tr key={order.id} className="border-b border-slate-600/30">
                    <td className="py-3">
                      <div className="text-white font-medium">{order.customer_name}</div>
                      <div className="text-white/50 text-sm">ID: {order.customer_telegram_id}</div>
                    </td>
                    <td className="py-3 text-white">{order.quantity}</td>
                    <td className="py-3 text-white font-medium">{formatCurrency(order.total)}</td>
                    <td className="py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${order.payment_status === 'paid' ? 'bg-green-500/20 text-green-400' : order.payment_status === 'pending' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-red-500/20 text-red-400'}`}>{order.payment_status}</span>
                    </td>
                    <td className="py-3 text-white/70">{new Date(order.created_at).toLocaleDateString('id-ID')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-white/50">Belum ada orders untuk produk ini</div>
        )}
      </div>

      {/* Customer Analytics */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
        <h3 className="text-xl font-bold text-white mb-4">Top Customers</h3>
        {customerAnalytics.topCustomers.length > 0 ? (
          <div className="space-y-3">
            {customerAnalytics.topCustomers.map((customer, index) => (
              <div key={customer.customer_telegram_id} className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold text-sm">{index + 1}</div>
                  <div>
                    <div className="text-white font-medium">{customer.customer_name}</div>
                    <div className="text-white/50 text-sm">{customer.total_orders} orders</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-white font-bold">{formatCurrency(customer.total_spent)}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-white/50">Belum ada data customer</div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
        <h3 className="text-xl font-bold text-white mb-4">Quick Actions</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <button type="button" onClick={() => navigator.clipboard.writeText(product.id)} className="flex items-center gap-3 p-4 bg-slate-800/50 hover:bg-slate-700/50 rounded-xl transition-colors">
            <Copy className="w-5 h-5 text-blue-400" />
            <div className="text-left">
              <div className="text-white font-medium">Copy Product ID</div>
              <div className="text-white/60 text-sm">Salin ID produk</div>
            </div>
          </button>

          <button type="button" onClick={() => window.open(`/api/products/${product.id}/export`, '_blank')} className="flex items-center gap-3 p-4 bg-slate-800/50 hover:bg-slate-700/50 rounded-xl transition-colors">
            <Download className="w-5 h-5 text-green-400" />
            <div className="text-left">
              <div className="text-white font-medium">Export Data</div>
              <div className="text-white/60 text-sm">Download laporan</div>
            </div>
          </button>

          <button type="button" onClick={() => router.push(`/dashboard/products/${product.id}/analytics`)} className="flex items-center gap-3 p-4 bg-slate-800/50 hover:bg-slate-700/50 rounded-xl transition-colors">
            <ExternalLink className="w-5 h-5 text-purple-400" />
            <div className="text-left">
              <div className="text-white font-medium">View Analytics</div>
              <div className="text-white/60 text-sm">Lihat detail analytics</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
