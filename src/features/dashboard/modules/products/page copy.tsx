'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Image from 'next/image';
import { Plus, Edit3, Trash2, Eye, EyeOff, Search, Package, DollarSign, Loader2, Store, HelpCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import { ProductForm } from '../../components/ProductForm';
import { ProductPreviewModal } from './components/ProductPreviewModal';
import { useSubscription } from '@/hooks/useSubscription';
import { useSubscriptionLimits } from '@/contexts/auth';
import { ResponsiveModal } from '@/components/ResponsiveModal';
import { SubscriptionErrorMessage } from '@/components/SubscriptionErrorMessage';
import {
  useStores,
  useProducts,
  useProductStats,
  useCategories,
  useToggleProductStatus,
  useDeleteProduct,
  useCreateProduct,
  useUpdateProduct,
} from '@/features/products/hooks/useProducts';
import type { Product, Store as StoreType } from '@/features/products/types';

export default function ProductsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(5);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 500);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [selectedProductForPreview, setSelectedProductForPreview] = useState<Product | null>(null);
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { stores, loading: storesLoading } = useStores();
  const { products, total: totalProducts, loading: productsLoading, isFetching, refetch: refetchProducts } = useProducts({
    page: currentPage,
    limit: itemsPerPage,
    search: debouncedSearchTerm,
    category: selectedCategory,
    status: selectedStatus,
  });
  const { stats: totalStats, loading: statsLoading, refetch: refetchStats } = useProductStats();
  const { categories: dynamicCategories, loading: categoriesLoading } = useCategories();
  const { limits: subscriptionLimits, isLoading: limitsLoading, refetch: refetchLimits } = useSubscriptionLimits();

  const toggleProductStatusMutation = useToggleProductStatus();
  const deleteProductMutation = useDeleteProduct();
  const createProductMutation = useCreateProduct();
  const updateProductMutation = useUpdateProduct();

  const { planName, isOnTrial, daysUntilTrialEnd } = useSubscription();

  const loading = storesLoading || (productsLoading && products.length === 0) || statsLoading || categoriesLoading || limitsLoading;

  const productLimits = useMemo(() => {
    const maxProductsPerStore = subscriptionLimits?.limits?.max_products_per_store;
    const usageProducts = subscriptionLimits?.usage?.products ?? totalProducts;
    const hasKnownLimit = typeof maxProductsPerStore === 'number';
    const hasUnlimitedLimit = maxProductsPerStore === -1;
    const resolvedLimit = hasKnownLimit ? maxProductsPerStore : null;
    const resolvedPercentage =
      hasUnlimitedLimit || !hasKnownLimit || !maxProductsPerStore || maxProductsPerStore <= 0
        ? 0
        : (usageProducts / maxProductsPerStore) * 100;

    return {
      allowed: hasUnlimitedLimit || (!hasKnownLimit ? true : usageProducts < maxProductsPerStore),
      current: usageProducts,
      limit: hasUnlimitedLimit ? -1 : (resolvedLimit ?? 0),
      percentage: resolvedPercentage,
      nearLimit: subscriptionLimits?.warnings?.products_near_limit ?? resolvedPercentage >= 80,
      planName: subscriptionLimits?.subscription?.plan_name || planName || 'Unknown Plan'
    };
  }, [subscriptionLimits, totalProducts, planName]);
  const canCreateProduct = productLimits.allowed;
  const isApproachingProductLimit = productLimits.nearLimit;

  const storeNameById = useMemo(() => {
    return stores.reduce<Record<string, string>>((acc, store) => {
      acc[store.id] = store.name;
      return acc;
    }, {});
  }, [stores]);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(totalProducts / itemsPerPage)), [totalProducts, itemsPerPage]);

  const categories = useMemo(() => ['all', ...dynamicCategories], [dynamicCategories]);
  const statuses = useMemo(() => ['all', 'active', 'inactive', 'out_of_stock'], []);

  const refreshProductsData = useCallback(() => {
    refetchProducts();
    refetchStats();
    refetchLimits();
  }, [refetchProducts, refetchStats, refetchLimits]);

  useEffect(() => {
    const handleRefreshProducts = () => {
      refreshProductsData();
    };

    window.addEventListener('refreshProductsData', handleRefreshProducts);
    return () => {
      window.removeEventListener('refreshProductsData', handleRefreshProducts);
    };
  }, [refreshProductsData]);

  const toggleProductStatus = async (productId: string) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    toggleProductStatusMutation.mutate({
      productId,
      currentStatus: product.status,
    });
  };

  const deleteProduct = async (productId: string) => {
    deleteProductMutation.mutate(productId);
  };

  const handleAddProduct = () => {
    if (!canCreateProduct) {
      setError(`limit_reached:produk:${productLimits.limit}:${productLimits.current}`);
      return;
    }

    setEditingProduct(null);
    setShowProductForm(true);
  };

  const handleEditProduct = (product: Product) => {
    setEditingProduct(product);
    setShowProductForm(true);
  };

  const handlePreviewProduct = (product: Product) => {
    setSelectedProductForPreview(product);
    setShowPreviewModal(true);
  };

  const handleSaveProduct = async (productData: Partial<Product>) => {
    try {
      if (editingProduct) {
        await updateProductMutation.mutateAsync({
          id: editingProduct.id,
          name: productData.name,
          description: productData.description,
          price: productData.price,
          stock: productData.stock,
          category: productData.category,
          image_url: productData.image_url,
          status: productData.status,
          sku: productData.sku,
          product_type: productData.product_type,
          metadata: productData.metadata || {},
        });
      } else {
        if (!productData.store_id) {
          throw new Error('Store harus dipilih');
        }

        await createProductMutation.mutateAsync({
          store_id: productData.store_id,
          name: productData.name || '',
          description: productData.description || null,
          price: productData.price || 0,
          stock: productData.stock || 0,
          category: productData.category || null,
          image_url: productData.image_url || null,
          status: productData.status || 'active',
          sku: productData.sku || null,
          product_type: productData.product_type || 'physical',
          metadata: productData.metadata || {},
        });
      }

      setShowProductForm(false);
      setEditingProduct(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan produk');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'inactive':
        return 'bg-gray-100 text-gray-800 border-gray-200';
      case 'out_of_stock':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <Eye className="w-3 h-3" />;
      case 'inactive':
        return <EyeOff className="w-3 h-3" />;
      case 'out_of_stock':
        return <Package className="w-3 h-3" />;
      default:
        return <EyeOff className="w-3 h-3" />;
    }
  };

  if (loading && products.length === 0 && !searchTerm) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
          <span className="ml-2 text-white/70">Memuat produk...</span>
        </div>
      </div>
    );
  }

  if (error) {
    // Check if this is a subscription limit error (format: "limit_reached:feature:limit:current")
    const limitMatch = error.match(/^limit_reached:(.+):(\d+):(\d+)$/);
    if (limitMatch) {
      return (
        <div className="p-6 space-y-6">
          <SubscriptionErrorMessage
            type="limit_reached"
            feature={limitMatch[1]}
            limit={parseInt(limitMatch[2])}
            current={parseInt(limitMatch[3])}
          />
          <div className="text-center">
            <button
              type="button"
              onClick={() => setError(null)}
              className="mt-2 bg-slate-700/50 hover:bg-slate-700/80 text-white/80 px-4 py-2 rounded-lg transition-colors text-sm">
              Tutup
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="p-6 space-y-6">
        <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
          <h3 className="text-red-400 font-semibold mb-2">Error</h3>
          <p className="text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              refreshProductsData();
            }}
            className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors">
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 sm:gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-white">Product Management</h1>
            {isFetching && products.length > 0 && <Loader2 className="w-5 h-5 text-white/50 animate-spin" />}
          </div>
          <p className="text-white/70 mt-1 text-sm sm:text-base">Kelola produk digital untuk toko Anda</p>
        </div>

        {canCreateProduct ? (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button type="button" onClick={handleAddProduct} className="flex items-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-3 sm:px-4 py-2 rounded-xl font-medium transition-all duration-200 text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Tambah Produk</span>
              <span className="sm:hidden">Tambah Produk</span>
            </button>
            <button type="button" onClick={() => setShowTutorialModal(true)} className="flex items-center gap-2 bg-slate-700/60 hover:bg-slate-700/80 border border-slate-600 text-white/90 px-3 sm:px-4 py-2 rounded-xl font-medium transition-all duration-200 text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Bantuan</span>
              <span className="sm:hidden">Bantuan</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button type="button" disabled className="flex items-center gap-2 bg-gray-600 text-gray-400 px-3 sm:px-4 py-2 rounded-xl font-medium cursor-not-allowed text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Limit Produk Tercapai</span>
                <span className="sm:hidden">Limit Tercapai</span>
              </button>
              <button type="button" onClick={() => setShowTutorialModal(true)} className="flex items-center gap-2 bg-slate-700/60 hover:bg-slate-700/80 border border-slate-600 text-white/90 px-3 sm:px-4 py-2 rounded-xl font-medium transition-all duration-200 text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
                <HelpCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Tutorial</span>
                <span className="sm:hidden">Bantuan</span>
              </button>
            </div>
            <div className="text-xs text-orange-400 text-center">
              {productLimits.limit === -1 ? 'Unlimited' : `${productLimits.current}/${productLimits.limit}`} produk • Plan {productLimits.planName}
            </div>
          </div>
        )}
      </div>

      {/* Subscription Limits Warning */}
      {isApproachingProductLimit && (
        <div className="bg-orange-500/10 border border-orange-500/30 rounded-2xl p-4 mb-6">
          <div className="flex items-center gap-3">
            <Package className="w-5 h-5 text-orange-400" />
            <div className="flex-1">
              <h3 className="text-orange-400 font-semibold">Mendekati Limit Produk</h3>
              <p className="text-orange-300/80 text-sm">
                Anda telah menggunakan {productLimits.current} dari {productLimits.limit} produk yang tersedia di plan {productLimits.planName}.{isOnTrial && ` Trial berakhir dalam ${daysUntilTrialEnd} hari.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const upgradeEvent = new CustomEvent('openUpgradeModal', {
                  detail: { targetPlan: 'pro' }
                });
                window.dispatchEvent(upgradeEvent);
              }}
              className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              Upgrade Sekarang
            </button>
          </div>
        </div>
      )}

      {/* Stats Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Total Products */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-blue-500/20 border border-blue-500/30 rounded-lg">
              <Package className="w-5 h-5 text-blue-400" />
            </div>
            <div className=" text-2xl font-bold text-white">{totalProducts}</div>
          </div>
          <h3 className="text-white/90 font-medium text-sm">Total Products</h3>
          <p className="text-white/50 text-xs mt-1">{productLimits.limit === -1 ? 'Unlimited' : `${productLimits.current}/${productLimits.limit} used`}</p>
        </div>

        {/* Active Products */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-green-500/20 border border-green-500/30 rounded-lg">
              <Eye className="w-5 h-5 text-green-400" />
            </div>
            <div className="text-2xl font-bold text-white">{totalStats.activeProducts}</div>
          </div>
          <h3 className="text-white/90 font-medium text-sm">Active Products</h3>
          <p className="text-white/50 text-xs mt-1">{totalStats.totalSales} total sold</p>
        </div>

        {/* Total Revenue */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-purple-500/20 border border-purple-500/30 rounded-lg">
              <DollarSign className="w-5 h-5 text-purple-400" />
            </div>
            <div className="text-2xl font-bold text-white truncate">{formatCurrency(totalStats.totalRevenue)}</div>
          </div>
          <h3 className="text-white/90 font-medium text-sm">Total Revenue</h3>
          <p className="text-white/50 text-xs mt-1">From all products</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:gap-4">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/50 w-4 h-4 sm:w-5 sm:h-5" />
            <input
              type="text"
              placeholder="Cari produk..."
              value={searchTerm}
              onChange={e => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl pl-9 sm:pl-10 pr-4 py-2 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm sm:text-base"
            />
          </div>

          {/* Filters Row */}
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={e => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="flex-1 bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-white text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-orange-500/50"
              title="Filter berdasarkan kategori">
              {categories.map(cat => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? 'Semua Kategori' : cat}
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={e => {
                setSelectedStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="flex-1 bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-3 sm:px-4 py-2 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm sm:text-base"
              title="Filter berdasarkan status">
              {statuses.map(status => (
                <option key={status} value={status}>
                  {status === 'all' ? 'Semua Status' : status === 'active' ? 'Aktif' : status === 'inactive' ? 'Tidak Aktif' : 'Stok Habis'}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Products Grid */}
      <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 ${isFetching ? 'opacity-70 pointer-events-none' : ''} transition-opacity duration-200`}>
        {products.length === 0 ? (
          <div className="col-span-full py-12 text-center text-white/50 bg-slate-700/20 rounded-2xl border border-slate-600/30 border-dashed">
            <Package className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>Tidak ada produk ditemukan{searchTerm ? ` untuk "${searchTerm}"` : ''}</p>
          </div>
        ) : (
          products.map(product => (
            <div key={product.id} className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-6 hover:bg-slate-700/60 hover:border-slate-500/70 hover:shadow-lg hover:shadow-slate-900/20 transition-all duration-300 cursor-pointer group relative" onClick={() => handlePreviewProduct(product)}>
              {/* Click indicator */}
              <div className="absolute inset-0 bg-gradient-to-r from-blue-500/5 to-purple-500/5 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
              {/* Product Header */}
              <div className="flex items-start justify-between mb-3 sm:mb-4 relative">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 bg-slate-800/50 rounded-xl flex items-center justify-center border border-slate-600/30 group-hover:border-blue-500/50 transition-colors flex-shrink-0">{product.image_url ? <Image src={product.image_url} alt={product.name} width={32} height={32} className="w-6 h-6 sm:w-8 sm:h-8 object-contain rounded" /> : <Package className="w-5 h-5 sm:w-6 sm:h-6 text-white/50 group-hover:text-blue-400 transition-colors" />}</div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-white font-semibold text-base sm:text-lg group-hover:text-blue-100 transition-colors truncate">{product.name}</h3>
                    <p className="text-white/60 text-xs sm:text-sm truncate">{product.category || 'Tanpa Kategori'}</p>
                    {product.sku && <p className="text-white/40 text-xs truncate">SKU: {product.sku}</p>}
                  </div>
                </div>

                {/* Click to preview indicator */}
                <div className="absolute top-0 right-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                  <div className="bg-blue-500/20 text-blue-400 px-2 py-1 rounded-lg text-xs font-medium flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    Klik untuk preview
                  </div>
                </div>

                <div className="flex items-center gap-1 text-xs sm:text-sm">
                  <Store className="w-3 h-3 sm:w-4 sm:h-4 text-blue-400 flex-shrink-0" />
                  <span className="text-white/60 truncate">{storeNameById[product.store_id] || 'Unknown Store'}</span>
                </div>
              </div>

              {/* Description */}
              <p className="text-white/70 text-sm mb-4 line-clamp-2">{product.description || 'Tidak ada deskripsi'}</p>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-3 sm:mb-4">
                <div className="text-center">
                  <div className="text-white font-semibold text-sm sm:text-base">
                    {product.stock}
                    {(product.variant_count || 0) > 0 && <span className="text-blue-400 text-xs ml-1">({product.variant_count}v)</span>}
                  </div>
                  <div className="text-white/60 text-xs">
                    {product.product_type === 'digital' ? 'Total Stock' : 'Stock'}
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-white font-semibold text-sm sm:text-base">{formatNumber(product.sales || 0)}</div>
                  <div className="text-white/60 text-xs">Terjual</div>
                </div>
                <div className="text-center">
                  <div className="text-white font-semibold text-sm sm:text-base">{formatCurrency(product.revenue || 0)}</div>
                  <div className="text-white/60 text-xs">Revenue</div>
                </div>
              </div>

              {/* Status */}
              <div className="flex items-center justify-between mb-4">
                <span className={`px-3 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 ${getStatusColor(product.status)}`}>
                  {getStatusIcon(product.status)}
                  {product.status === 'active' ? 'Aktif' : product.status === 'inactive' ? 'Tidak Aktif' : 'Stok Habis'}
                </span>

                <div className="text-white/60 text-xs">Update: {new Date(product.updated_at).toLocaleDateString('id-ID')}</div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-2" onClick={e => e.stopPropagation()}>
                <button type="button" onClick={() => toggleProductStatus(product.id)} className={`flex-1 py-2 px-3 rounded-lg font-medium text-xs sm:text-sm transition-all duration-300 ${product.status === 'active' ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400' : 'bg-green-500/20 hover:bg-green-500/30 text-green-400'}`}>
                  {product.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                </button>

                <div className="flex gap-2">
                  <button type="button" onClick={() => handleEditProduct(product)} className="flex-1 sm:flex-none p-2 bg-green-500/20 hover:bg-green-500/30 text-green-400 rounded-lg transition-all duration-300" title="Edit produk">
                    <Edit3 className="w-3 h-3 sm:w-4 sm:h-4 mx-auto" />
                  </button>

                  <button type="button" onClick={() => deleteProduct(product.id)} className="flex-1 sm:flex-none p-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg transition-all duration-300" title="Hapus produk">
                    <Trash2 className="w-3 h-3 sm:w-4 sm:h-4 mx-auto" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination Controls */}
      {totalProducts > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-6 pt-4 border-t border-slate-600/50">
          <div className="flex items-center gap-4">
            <div className="text-sm text-gray-400 text-center sm:text-left">
              Menampilkan {(currentPage - 1) * itemsPerPage + 1} - {Math.min(currentPage * itemsPerPage, totalProducts)} dari {totalProducts} produk
            </div>

            <select
              title="Items per page"
              className="bg-slate-700 border border-slate-600 text-white rounded-lg px-2 py-1 text-sm outline-none focus:border-blue-500"
              value={itemsPerPage}
              onChange={e => {
                setItemsPerPage(parseInt(e.target.value));
                setCurrentPage(1);
              }}>
              <option value={5}>5 per halaman</option>
              <option value={10}>10 per halaman</option>
              <option value={20}>20 per halaman</option>
              <option value={50}>50 per halaman</option>
            </select>
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {/* Previous Button */}
            <button type="button" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1 || isFetching} className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-white" title="Halaman sebelumnya">
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Page Numbers */}
            {(() => {
              const totalPages = Math.max(1, Math.ceil(totalProducts / itemsPerPage));
              const maxVisiblePages = 5;
              let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
              const endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);

              if (endPage - startPage < maxVisiblePages - 1) {
                startPage = Math.max(1, endPage - maxVisiblePages + 1);
              }

              const pages = [];

              if (startPage > 1) {
                pages.push(
                  <button key={1} type="button" onClick={() => setCurrentPage(1)} className="px-3 py-2 rounded-lg text-sm font-medium transition-colors text-white bg-slate-700 hover:bg-slate-600">
                    1
                  </button>
                );
                if (startPage > 2) {
                  pages.push(
                    <span key="ellipsis-start" className="px-2 text-white/50">
                      ...
                    </span>
                  );
                }
              }

              for (let i = startPage; i <= endPage; i++) {
                pages.push(
                  <button key={i} type="button" onClick={() => setCurrentPage(i)} disabled={isFetching} className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${currentPage === i ? 'bg-blue-500 text-white' : 'text-white bg-slate-700 hover:bg-slate-600'} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {i}
                  </button>
                );
              }

              if (endPage < totalPages) {
                if (endPage < totalPages - 1) {
                  pages.push(
                    <span key="ellipsis-end" className="px-2 text-white/50">
                      ...
                    </span>
                  );
                }
                pages.push(
                  <button key={totalPages} type="button" onClick={() => setCurrentPage(totalPages)} className="px-3 py-2 rounded-lg text-sm font-medium transition-colors text-white bg-slate-700 hover:bg-slate-600">
                    {totalPages}
                  </button>
                );
              }

              return pages;
            })()}

            {/* Next Button */}
            <button type="button" onClick={() => setCurrentPage(p => p + 1)} disabled={currentPage >= totalPages || isFetching} className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-white" title="Halaman berikutnya">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Product Form Modal */}
      <ProductForm isOpen={showProductForm} onClose={() => setShowProductForm(false)} product={editingProduct} stores={stores as StoreType[]} onSave={handleSaveProduct} />

      {/* Product Preview Modal */}
      <ProductPreviewModal
        isOpen={showPreviewModal}
        onClose={() => {
          setShowPreviewModal(false);
          setSelectedProductForPreview(null);
        }}
        productId={selectedProductForPreview?.id || ''}
        onEdit={(product) => {
          setShowPreviewModal(false);
          setSelectedProductForPreview(null);
          handleEditProduct(product as unknown as Product);
        }}
        onDelete={productId => {
          deleteProduct(productId);
        }}
      />

      <ResponsiveModal isOpen={showTutorialModal} onClose={() => setShowTutorialModal(false)} title="Panduan Manajemen Produk" size="lg">
        <div className="space-y-4 text-white/80">
          <p className="text-sm">Ikuti panduan singkat ini untuk mulai mengelola produk digital Anda di Telegram Store dengan lancar.</p>

          <div className="space-y-3">
            <h3 className="text-white font-semibold">Langkah-langkah Utama</h3>
            <ul className="list-disc pl-5 space-y-2 text-sm">
              <li>
                <span className="font-semibold text-white">Tambah Produk:</span> Klik tombol <span className="font-semibold text-orange-300">Tambah Produk</span> untuk membuat produk baru. Isi nama, kategori, deskripsi, dan tipe produk (physical/digital).
              </li>
              <li>
                <span className="font-semibold text-white">Variasi &amp; Harga:</span> Tambahkan variasi produk dan tentukan harga masing-masing. Sistem otomatis menampilkan harga terendah sebagai harga produk.
              </li>
              <li>
                <span className="font-semibold text-white">Kelola Stok:</span> Untuk produk digital, kelola stok melalui jumlah akun tersedia atau impor akun secara massal. Untuk produk fisik, gunakan stok per variasi.
              </li>
              <li>
                <span className="font-semibold text-white">Preview &amp; Edit:</span> Gunakan <span className="font-semibold">Preview</span> untuk melihat tampilan produk. Anda dapat mengedit atau menghapus dari modal preview.
              </li>
              <li>
                <span className="font-semibold text-white">Status Produk:</span> Aktifkan atau nonaktifkan produk dengan tombol status pada kartu produk.
              </li>
              <li>
                <span className="font-semibold text-white">Filter &amp; Pencarian:</span> Gunakan kotak pencarian, filter toko, kategori, dan status untuk menemukan produk dengan cepat.
              </li>
              <li>
                <span className="font-semibold text-white">Impor Akun Digital:</span> Klik tombol <span className="font-semibold">Impor Akun</span> pada produk digital untuk menambah stok dari file.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-white font-semibold">Tips</h3>
            <ul className="list-disc pl-5 space-y-2 text-sm">
              <li>
                Perhatikan <span className="font-semibold">Product Limits</span> di kartu statistik. Upgrade plan jika mendekati batas.
              </li>
              <li>
                Gunakan <span className="font-semibold">filter</span> untuk mempercepat manajemen saat produk sudah banyak.
              </li>
              <li>Pastikan deskripsi dan gambar jelas agar meningkatkan kepercayaan pembeli.</li>
            </ul>
          </div>

          <div className="pt-2">
            <button type="button" onClick={() => setShowTutorialModal(false)} className="w-full bg-slate-700 hover:bg-slate-600 text-white py-2 rounded-lg font-medium transition-colors">
              Mengerti
            </button>
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
