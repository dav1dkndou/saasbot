'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Boxes,
  Loader2,
  RefreshCw,
  Calendar,
  Plus,
  X,
  Save,
  Download,
  Pencil,
  History,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from 'lucide-react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/auth';
import {
  useStock,
  useImportStock,
  useUpdateStock,
  useDeleteStock,
  useDeleteStockBulk,
  useUpdateStockBulkStatus,
} from '@/features/stock/hooks/useStock';
import type { Account, GetStockParams } from '@/features/stock/types';
import {
  STOCK_PAGINATION,
  STOCK_STATUS,
  STOCK_SORT_FIELDS,
  STOCK_TABS,
  STOCK_DEBOUNCE,
  STOCK_ERRORS,
  STOCK_SUCCESS,
  STOCK_IMPORT_FORM,
  STOCK_VALIDATION,
  STOCK_EXPORT_ACTION,
  STOCK_EXPORT_ACTION_CONFIG,
  STOCK_DATE_FORMAT,
} from '@/constant/stock';
import {
  getStatusBadge,
  formatDate,
  formatDateTime,
  parseAccounts,
  isDeletableAccount,
  exportAccountsToFile,
  groupVariantsByProduct,
  getPageNumbers,
  getPaginationDisplay,
  devLog,
  isDateExpired,
} from './utils/stockUtils';
import {
  useEditForm,
  useImportForm,
  useDeleteModal,
  useExportModal,
  useSelection,
} from './hooks/useStockForms';
import StockAuditLogs from './components/StockAuditLogs';

interface Product {
  id: string;
  name: string;
  product_type: 'digital' | 'physical';
}

interface Variant {
  id: string;
  name: string;
  product_id: string;
}

type SortField = (typeof STOCK_SORT_FIELDS)[keyof typeof STOCK_SORT_FIELDS];

export default function StockPage() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClientComponentClient();
  const formRef = useRef<HTMLDivElement>(null);

  // Core state
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Array<{ id: string; name: string }>>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [allVariants, setAllVariants] = useState<Variant[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [storesLoading, setStoresLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(false);

  // Filters
  const [selectedStore, setSelectedStore] = useState<string>('all');
  const [selectedProduct, setSelectedProduct] = useState<string>('all');
  const [selectedVariant, setSelectedVariant] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Pagination
  const [page, setPage] = useState<number>(STOCK_PAGINATION.DEFAULT_PAGE);
  const [limit, setLimit] = useState<number>(STOCK_PAGINATION.DEFAULT_LIMIT);

  // Sorting state
  const [sortBy, setSortBy] = useState<SortField>(STOCK_SORT_FIELDS.CREATED_AT);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Tab state
  const [activeTab, setActiveTab] = useState<string>(STOCK_TABS.STOCK);
  const [showImportForm, setShowImportForm] = useState(false);

  // Form states using custom hooks
  const importForm = useImportForm();
  const editForm = useEditForm();
  const deleteModal = useDeleteModal();
  const exportModal = useExportModal();
  const selection = useSelection();

  // Build query params for React Query hook
  const stockParams: GetStockParams = useMemo(
    () => ({
      page,
      limit,
      store_id: selectedStore,
      product_id: selectedProduct,
      variant_id: selectedVariant,
      status: selectedStatus,
      search: debouncedSearchTerm || undefined,
      sort_by: sortBy,
      sort_order: sortOrder,
    }),
    [page, limit, selectedStore, selectedProduct, selectedVariant, selectedStatus, debouncedSearchTerm, sortBy, sortOrder]
  );

  // React Query hooks
  const { data: stockData, isLoading: loading, refetch: refetchStock } = useStock(stockParams, !!user);

  const importStockMutation = useImportStock();
  const updateStockMutation = useUpdateStock();
  const deleteStockMutation = useDeleteStock();
  const deleteStockBulkMutation = useDeleteStockBulk();
  const updateBulkStatusMutation = useUpdateStockBulkStatus();

  // Derive data from React Query response
  const accounts = Array.isArray(stockData?.data) ? stockData.data : [];
  const total = stockData?.pagination?.total || 0;
  const stats = stockData?.stats || { total: 0, available: 0, used: 0, expired: 0, reserved: 0 };
  const totalPages = Math.ceil(total / limit);

  devLog('Stock data loaded:', { total, accountsCount: accounts.length, stats });

  // Fetch stores with error handling
  const fetchStores = useCallback(async () => {
    try {
      setStoresLoading(true);
      if (!user) return;

      const { data, error } = await supabase.from('stores').select('id, name').eq('user_id', user.id).order('name');

      if (error) throw error;
      setStores(data || []);
    } catch (err) {
      console.error('Error fetching stores:', err);
      toast.error('Gagal memuat data toko');
    } finally {
      setStoresLoading(false);
    }
  }, [supabase, user]);

  // Fetch products with error handling
  const fetchProducts = useCallback(async () => {
    try {
      setProductsLoading(true);
      if (!user) return;

      let query = supabase
        .from('products')
        .select('id, name, product_type, store_id, stores!inner(user_id)')
        .eq('stores.user_id', user.id)
        .eq('product_type', 'digital');

      if (selectedStore !== 'all') {
        query = query.eq('store_id', selectedStore);
      }

      const { data, error } = await query.order('name');

      if (error) throw error;
      setProducts(data || []);
    } catch (err) {
      console.error('Error fetching products:', err);
    } finally {
      setProductsLoading(false);
    }
  }, [supabase, selectedStore, user]);

  // Fetch all variants for import dropdown
  const fetchAllVariants = useCallback(async () => {
    try {
      if (!user) return;

      const { data, error } = await supabase
        .from('product_variants')
        .select('id, name, product_id, products!inner(name, stores!inner(user_id))')
        .eq('products.stores.user_id', user.id)
        .eq('is_active', true)
        .order('name');

      if (error) throw error;
      setAllVariants(data || []);
    } catch (err) {
      console.error('Error fetching all variants:', err);
    }
  }, [supabase, user]);

  // Fetch variants when product changes
  const fetchVariants = useCallback(async () => {
    if (selectedProduct === 'all') {
      setVariants([]);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('product_variants')
        .select('id, name, product_id')
        .eq('product_id', selectedProduct)
        .eq('is_active', true)
        .order('sort_order');

      if (error) throw error;
      setVariants(data || []);
    } catch (err) {
      console.error('Error fetching variants:', err);
    }
  }, [supabase, selectedProduct]);

  // Initialize data
  useEffect(() => {
    fetchStores();
  }, [fetchStores]);

  useEffect(() => {
    fetchProducts();
    fetchAllVariants();
  }, [fetchProducts, fetchAllVariants]);

  // Reset product when store changes
  useEffect(() => {
    setSelectedProduct('all');
  }, [selectedStore]);

  // Reset variant when product changes
  useEffect(() => {
    setSelectedVariant('all');
  }, [selectedProduct]);

  useEffect(() => {
    fetchVariants();
  }, [fetchVariants]);

  // Debounce search term
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, STOCK_DEBOUNCE.SEARCH);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Handle URL params from Variants page
  useEffect(() => {
    const productParam = searchParams.get('product');
    const variantParam = searchParams.get('variant');

    if (productParam) {
      setSelectedProduct(productParam);

      if (variantParam) {
        setSelectedVariant(variantParam);
        importForm.setVariantId(variantParam);
        setShowImportForm(true);
      }

      router.replace('/dashboard/stock', { scroll: false });
    }
  }, [searchParams, router, importForm]);

  // Reset page when filter changes
  useEffect(() => {
    setPage(1);
  }, [selectedStore, selectedProduct, selectedVariant, selectedStatus, debouncedSearchTerm]);

  // Handle import
  const handleImport = (): void => {
    if (!importForm.variantId) {
      toast.error(STOCK_ERRORS.NO_VARIANT_SELECTED);
      return;
    }

    if (!importForm.data.trim()) {
      toast.error(STOCK_ERRORS.NO_DATA_ENTERED);
      return;
    }

    const parsed = parseAccounts(importForm.data);
    if (parsed.length === 0) {
      toast.error(STOCK_ERRORS.MINIMAL_ACCOUNTS);
      return;
    }

    importStockMutation.mutate(
      {
        variant_id: importForm.variantId,
        accounts: parsed,
        expired_date: importForm.expiredDate || null,
        note: importForm.note || null,
      },
      {
        onSuccess: () => {
          importForm.reset();
          setShowImportForm(false);
        },
      }
    );
  };

  // Handle edit
  const confirmEdit = () => {
    if (!editForm.editingAccount) return;

    updateStockMutation.mutate(
      {
        id: editForm.editingAccount.id,
        email: editForm.email,
        password: editForm.password || null,
        status: editForm.status,
        expired_date: editForm.expiredDate || null,
      },
      {
        onSuccess: () => {
          editForm.closeModal();
        },
      }
    );
  };

  // Handle delete
  const confirmDelete = async () => {
    if (deleteModal.deleteType === 'single' && deleteModal.accountId) {
      const account = accounts.find(a => a.id === deleteModal.accountId);
      if (!account || !isDeletableAccount(account)) {
        toast.error(STOCK_ERRORS.SOLD_ITEMS_CANNOT_DELETE);
        deleteModal.closeModal();
        return;
      }

      deleteStockMutation.mutate(deleteModal.accountId, {
        onSuccess: () => {
          deleteModal.closeModal();
        },
      });
    } else if (deleteModal.deleteType === 'bulk' && selection.selectedIds.size > 0) {
      const deletableIds = Array.from(selection.selectedIds).filter(id => {
        const account = accounts.find(a => a.id === id);
        return account ? isDeletableAccount(account) : false;
      });

      const skippedCount = selection.selectedIds.size - deletableIds.length;

      if (deletableIds.length === 0) {
        toast.error(STOCK_ERRORS.ALL_SOLD);
        deleteModal.closeModal();
        return;
      }

      deleteStockBulkMutation.mutate(deletableIds, {
        onSuccess: () => {
          if (skippedCount > 0) {
            toast.info(`${skippedCount} item terjual dilewati.`);
          }
          selection.clearSelection();
          deleteModal.closeModal();
        },
      });
    }
  };

  // Handle export
  const handleExport = () => {
    if (selection.selectedIds.size === 0) {
      toast.error(STOCK_ERRORS.NO_SELECTION);
      return;
    }
    exportModal.openModal();
  };

  const confirmExport = async () => {
    exportModal.setExporting(true);
    try {
      const selectedAccounts = accounts.filter(acc => selection.selectedIds.has(acc.id));

      exportAccountsToFile(selectedAccounts);

      if (exportModal.action !== STOCK_EXPORT_ACTION.NONE) {
        await updateBulkStatusMutation.mutateAsync({
          account_ids: Array.from(selection.selectedIds),
          status: exportModal.action as 'used' | 'reserved',
        });
        const actionText = exportModal.action === 'used' ? 'ditandai terjual' : 'ditandai reserved';
        toast.success(STOCK_SUCCESS.EXPORT_WITH_STATUS(selection.selectedIds.size, actionText));
      } else {
        toast.success(STOCK_SUCCESS.EXPORT(selection.selectedIds.size));
      }

      selection.clearSelection();
      exportModal.closeModal();
    } catch (err) {
      console.error('Error exporting:', err);
      toast.error(err instanceof Error ? err.message : 'Gagal mengekspor akun');
    } finally {
      exportModal.setExporting(false);
    }
  };

  // Handle column sorting
  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
    setPage(1);
  };

  // Component: Sortable Header
  const SortableHeader = ({ field, label, className = '' }: { field: SortField; label: string; className?: string }) => (
    <th
      className={`text-left text-white/70 text-xs font-medium px-3 py-3 cursor-pointer hover:text-white transition-colors select-none ${className}`}
      onClick={() => handleSort(field)}
    >
      <div className="flex items-center gap-1">
        {label}
        {sortBy === field ? (
          sortOrder === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
        ) : (
          <ArrowUpDown className="w-3 h-3 opacity-30" />
        )}
      </div>
    </th>
  );

  // Scroll to form when opening
  const handleToggleImportForm = () => {
    setShowImportForm(!showImportForm);
    if (!showImportForm) {
      setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, STOCK_DEBOUNCE.FORM_SCROLL);
    }
  };

  return (
    <>
      <div className="p-4 sm:p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-white">Kelola Stok</h1>
                <p className="text-white/70 text-sm">Kelola stok akun digital produk Anda</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => refetchStock()}
              className="flex items-center gap-2 bg-slate-600 hover:bg-slate-500 text-white px-4 py-2 rounded-xl font-medium transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
            <button
              onClick={handleToggleImportForm}
              className="flex items-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-4 py-2 rounded-xl font-medium transition-all"
            >
              {showImportForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {showImportForm ? 'Tutup Form' : 'Tambah Stok'}
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-slate-600/30 pb-4">
          <button
            onClick={() => setActiveTab(STOCK_TABS.STOCK)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-medium transition-all ${
              activeTab === STOCK_TABS.STOCK
                ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                : 'bg-slate-700/40 text-white/70 hover:bg-slate-700/60 border border-transparent'
            }`}
          >
            <Boxes className="w-4 h-4" />
            Daftar Stok
          </button>
          <button
            onClick={() => setActiveTab(STOCK_TABS.LOGS)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-medium transition-all ${
              activeTab === STOCK_TABS.LOGS
                ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                : 'bg-slate-700/40 text-white/70 hover:bg-slate-700/60 border border-transparent'
            }`}
          >
            <History className="w-4 h-4" />
            Audit Log
          </button>
        </div>

        {/* Conditional Content Based on Active Tab */}
        {activeTab === STOCK_TABS.LOGS ? (
          <StockAuditLogs />
        ) : (
          <>
            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-slate-700/40 border border-slate-600/50 rounded-xl p-4">
                <p className="text-white/50 text-sm">Total Akun</p>
                <p className="text-2xl font-bold text-white">{stats.total}</p>
              </div>
              <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
                <p className="text-green-400/70 text-sm">Tersedia</p>
                <p className="text-2xl font-bold text-green-400">{stats.available}</p>
              </div>
              <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4">
                <p className="text-red-400/70 text-sm">Terjual</p>
                <p className="text-2xl font-bold text-red-400">{stats.used}</p>
              </div>
              <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4">
                <p className="text-yellow-400/70 text-sm">Reserved</p>
                <p className="text-2xl font-bold text-yellow-400">{stats.reserved}</p>
              </div>
              <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4">
                <p className="text-red-400/70 text-sm">Expired</p>
                <p className="text-2xl font-bold text-red-400">{stats.expired}</p>
              </div>
            </div>

            {/* Import Form */}
            {showImportForm && (
              <div ref={formRef} className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
                <h3 className="text-lg font-semibold text-white mb-1">Tambahkan Stok Produk</h3>
                <p className="text-white/50 text-sm mb-4">Tambahkan stok produk dengan mudah dan cepat</p>

                <div className="space-y-4">
                  <div>
                    <label className="block text-white/70 text-sm mb-1">Pilih salah satu varian produk untuk kita stock</label>
                    <select
                      value={importForm.variantId}
                      onChange={e => importForm.setVariantId(e.target.value)}
                      className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                    >
                      <option value="">-- Pilih Variant Produk --</option>
                      {Object.entries(groupVariantsByProduct(allVariants)).map(([productId, group]) => (
                        <optgroup key={productId} label={group.productName}>
                          {group.variants.map(v => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-white/70 text-sm mb-1">Data Stock ({STOCK_IMPORT_FORM.DATA_HELP_TEXT})</label>
                    <textarea
                      value={importForm.data}
                      onChange={e => importForm.setData(e.target.value)}
                      placeholder={STOCK_IMPORT_FORM.PLACEHOLDER}
                      rows={5}
                      className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5 placeholder:text-white/30"
                    />
                  </div>

                  <div>
                    <label className="block text-white/70 text-sm mb-1">Expired batch (opsional tapi di isi lebih baik)</label>
                    <input
                      type="date"
                      value={importForm.expiredDate}
                      onChange={e => importForm.setExpiredDate(e.target.value)}
                      className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                    />
                  </div>

                  <button
                    onClick={handleImport}
                    disabled={importStockMutation.isPending || !importForm.variantId || !importForm.data.trim()}
                    className="flex items-center gap-2 bg-white hover:bg-gray-100 text-slate-900 px-6 py-2.5 rounded-xl font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {importStockMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Simpan Stock
                  </button>
                </div>
              </div>
            )}

            {/* Filters */}
            <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4">
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                <input
                  type="text"
                  placeholder="Cari email atau order ID..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
                <select
                  value={selectedStore}
                  onChange={e => setSelectedStore(e.target.value)}
                  disabled={storesLoading}
                  className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  <option value="all">Semua Store</option>
                  {stores.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedProduct}
                  onChange={e => setSelectedProduct(e.target.value)}
                  disabled={productsLoading}
                  className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  <option value="all">Semua Produk</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedVariant}
                  onChange={e => setSelectedVariant(e.target.value)}
                  disabled={selectedProduct === 'all'}
                  className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  <option value="all">Semua Variant</option>
                  {variants.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedStatus}
                  onChange={e => setSelectedStatus(e.target.value)}
                  className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">Semua Status</option>
                  <option value={STOCK_STATUS.AVAILABLE}>Tersedia</option>
                  <option value={STOCK_STATUS.USED}>Terjual</option>
                  <option value={STOCK_STATUS.RESERVED}>Reserved</option>
                  <option value={STOCK_STATUS.EXPIRED}>Expired</option>
                </select>

                <select
                  value={limit}
                  onChange={e => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                >
                  {STOCK_PAGINATION.AVAILABLE_LIMITS.map(l => (
                    <option key={l} value={l}>
                      {l}/hal
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Bulk Actions */}
            {selection.selectedIds.size > 0 && (
              <div className="bg-slate-700/60 border border-slate-600/50 rounded-xl p-3 flex items-center justify-between">
                <span className="text-white/70 text-sm">{selection.selectedIds.size} akun dipilih</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExport}
                    disabled={exportModal.isExporting}
                    className="flex items-center gap-2 bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    {exportModal.isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    Export
                  </button>
                  <button
                    onClick={() => deleteModal.openModal('bulk')}
                    className="flex items-center gap-2 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    Hapus
                  </button>
                </div>
              </div>
            )}

            {/* Accounts Table */}
            <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                </div>
              ) : accounts.length === 0 ? (
                <div className="text-center py-12">
                  <Boxes className="w-12 h-12 mx-auto text-white/30 mb-3" />
                  <p className="text-white/50">Tidak ada akun ditemukan</p>
                  <p className="text-white/30 text-sm mt-1">Pilih produk dan import akun untuk memulai</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-800/50">
                      <tr>
                        <th className="w-10 px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selection.selectedIds.size === accounts.length && accounts.length > 0}
                            onChange={() => selection.toggleSelectAll(accounts.map(a => a.id))}
                            className="w-4 h-4 rounded border-slate-500 bg-slate-700 text-blue-500 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                          />
                        </th>
                        <SortableHeader field={STOCK_SORT_FIELDS.EMAIL} label="Email/Kode" />
                        <SortableHeader field={STOCK_SORT_FIELDS.PRODUCT} label="Produk" className="hidden md:table-cell" />
                        <SortableHeader field={STOCK_SORT_FIELDS.VARIANT} label="Variant" className="hidden sm:table-cell" />
                        <SortableHeader field={STOCK_SORT_FIELDS.STATUS} label="Status" />
                        <SortableHeader field={STOCK_SORT_FIELDS.EXPIRED_DATE} label="Expired" />
                        <th className="text-left text-white/70 text-xs font-medium px-3 py-3">Order</th>
                        <SortableHeader field={STOCK_SORT_FIELDS.CREATED_AT} label="Ditambahkan" className="hidden lg:table-cell" />
                        <SortableHeader field={STOCK_SORT_FIELDS.USED_AT} label="Terjual Pada" className="hidden lg:table-cell" />
                        <th className="text-right text-white/70 text-xs font-medium px-3 py-3">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-600/30">
                      {accounts.map(account => (
                        <tr key={account.id} className="hover:bg-slate-700/30 transition-colors">
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={selection.selectedIds.has(account.id)}
                              onChange={() => selection.toggleSelect(account.id)}
                              className="w-4 h-4 rounded border-slate-500 bg-slate-700 text-blue-500 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="text-white font-medium text-xs">{account.email}</span>
                          </td>
                          <td className="px-3 py-2.5 md:table-cell">
                            <span className="text-white/80 text-xs">{account.products?.name || '-'}</span>
                          </td>
                          <td className="px-3 py-2.5 sm:table-cell">
                            <span className="text-white/60 text-xs">{account.product_variants?.name || '-'}</span>
                          </td>
                          <td className="px-3 py-2.5">{getStatusBadge(account.status)}</td>
                          <td className="px-3 py-2.5">
                            {account.expired_date ? (
                              <span
                                className={`text-xs flex items-center gap-1 ${
                                  isDateExpired(account.expired_date) ? 'text-red-400' : 'text-yellow-400'
                                }`}
                              >
                                <Calendar className="w-3 h-3" />
                                {formatDate(account.expired_date)}
                              </span>
                            ) : (
                              <span className="text-white/30 text-xs">-</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {account.order_id ? (
                              <Link
                                href={`/orders/${account.order_id}`}
                                className="text-blue-400 text-xs font-mono hover:text-blue-300 hover:underline transition-colors"
                              >
                                {account.order_id.slice(0, 8)}...
                              </Link>
                            ) : (
                              <span className="text-white/30 text-xs">-</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 hidden lg:table-cell">
                            <span
                              className="text-white/60 text-xs"
                              title={account.created_at ? new Date(account.created_at).toLocaleString('id-ID') : ''}
                            >
                              {account.created_at ? formatDateTime(account.created_at) : '-'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 hidden lg:table-cell">
                            {account.used_at ? (
                              <span className="text-green-400 text-xs" title={new Date(account.used_at).toLocaleString('id-ID')}>
                                {formatDateTime(account.used_at)}
                              </span>
                            ) : (
                              <span className="text-white/30 text-xs">-</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => editForm.openModal(account)}
                                className="p-1.5 hover:bg-blue-500/20 rounded-lg transition-colors"
                                title="Edit"
                              >
                                <Pencil className="w-4 h-4 text-blue-400" />
                              </button>
                              <button
                                onClick={() => deleteModal.openModal('single', account.id)}
                                disabled={!isDeletableAccount(account)}
                                className={`p-1.5 rounded-lg transition-colors ${
                                  !isDeletableAccount(account) ? 'opacity-30 cursor-not-allowed' : 'hover:bg-red-500/20'
                                }`}
                                title={!isDeletableAccount(account) ? 'Tidak dapat dihapus (sudah terjual)' : 'Hapus'}
                              >
                                <Trash2
                                  className={`w-4 h-4 ${!isDeletableAccount(account) ? 'text-gray-500' : 'text-red-400'}`}
                                />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Pagination */}
              {!loading && total > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-600/30">
                  <span className="text-white/50 text-xs">
                    {getPaginationDisplay(page, limit, total).start} - {getPaginationDisplay(page, limit, total).end} dari {total}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="p-1.5 hover:bg-slate-600/50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4 text-white" />
                    </button>

                    {getPageNumbers(page, totalPages).map((p, idx) =>
                      typeof p === 'number' ? (
                        <button
                          key={idx}
                          onClick={() => setPage(p)}
                          className={`min-w-[32px] h-8 px-2 text-xs rounded-lg transition-colors ${
                            page === p ? 'bg-blue-500 text-white font-medium' : 'text-white/70 hover:bg-slate-600/50'
                          }`}
                        >
                          {p}
                        </button>
                      ) : (
                        <span key={idx} className="text-white/30 px-1">
                          ...
                        </span>
                      )
                    )}

                    <button
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      className="p-1.5 hover:bg-slate-600/50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4 text-white" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Export Modal */}
        {exportModal.showModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-slate-800 border border-slate-600 rounded-2xl p-6 w-full max-w-md">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-white">Export Akun</h3>
                <button
                  onClick={() => exportModal.closeModal()}
                  className="p-1 hover:bg-slate-700 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5 text-white/70" />
                </button>
              </div>

              <p className="text-white/60 text-sm mb-4">Export {selection.selectedIds.size} akun ke file .txt</p>

              <div className="space-y-3 mb-6">
                {Object.entries(STOCK_EXPORT_ACTION_CONFIG).map(([key, config]) => (
                  <label key={key} className="flex items-center gap-3 p-3 bg-slate-700/50 rounded-xl cursor-pointer hover:bg-slate-700 transition-colors">
                    <input
                      type="radio"
                      name="exportAction"
                      value={key}
                      checked={exportModal.action === key}
                      onChange={() => exportModal.setAction(key as any)}
                      className="w-4 h-4 text-blue-500 focus:ring-blue-500"
                    />
                    <div>
                      <div className="text-white font-medium">{config.label}</div>
                      <div className="text-white/50 text-xs">{config.description}</div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => exportModal.closeModal()}
                  className="flex-1 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition-colors"
                >
                  Batal
                </button>
                <button
                  onClick={confirmExport}
                  disabled={exportModal.isExporting}
                  className="flex-1 px-4 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-xl font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {exportModal.isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {exportModal.isExporting ? 'Processing...' : 'Export'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteModal.showModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-slate-800 border border-slate-600 rounded-2xl p-6 w-full max-w-md">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-3 bg-red-500/20 rounded-full">
                  <Trash2 className="w-6 h-6 text-red-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-white">Konfirmasi Hapus</h3>
                  <p className="text-white/60 text-sm">
                    {deleteModal.deleteType === 'bulk'
                      ? `Hapus ${selection.selectedIds.size} akun yang dipilih?`
                      : 'Hapus akun ini?'}
                  </p>
                </div>
              </div>

              <p className="text-white/70 text-sm mb-6">Akun yang dihapus tidak dapat dikembalikan. Pastikan Anda sudah yakin sebelum melanjutkan.</p>

              <div className="flex gap-3">
                <button
                  onClick={() => deleteModal.closeModal()}
                  disabled={deleteStockMutation.isPending || deleteStockBulkMutation.isPending}
                  className="flex-1 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={deleteStockMutation.isPending || deleteStockBulkMutation.isPending}
                  className="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {deleteStockMutation.isPending || deleteStockBulkMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menghapus...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      Hapus
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editForm.showModal && editForm.editingAccount && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-slate-800 border border-slate-600 rounded-2xl p-6 w-full max-w-md">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-3 bg-blue-500/20 rounded-full">
                  <Pencil className="w-6 h-6 text-blue-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-white">Edit Akun</h3>
                  <p className="text-white/60 text-sm">Ubah email atau password akun</p>
                </div>
              </div>

              <div className="space-y-4 mb-6">
                <div>
                  <label className="block text-white/70 text-sm mb-2">Email/Kode</label>
                  <input
                    type="text"
                    value={editForm.email}
                    onChange={e => editForm.setEmail(e.target.value)}
                    className="w-full bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500"
                    placeholder="Email atau kode akun"
                  />
                </div>
                <div>
                  <label className="block text-white/70 text-sm mb-2">Password</label>
                  <input
                    type="text"
                    value={editForm.password}
                    onChange={e => editForm.setPassword(e.target.value)}
                    className="w-full bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500"
                    placeholder="Password (kosongkan jika tidak ada)"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-white/70 text-sm mb-2">Status</label>
                    <select
                      value={editForm.status}
                      onChange={e => editForm.setStatus(e.target.value)}
                      className="w-full bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500"
                    >
                      <option value={STOCK_STATUS.AVAILABLE}>Tersedia</option>
                      <option value={STOCK_STATUS.USED}>Terjual</option>
                      <option value={STOCK_STATUS.RESERVED}>Reserved</option>
                      <option value={STOCK_STATUS.EXPIRED}>Expired</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-white/70 text-sm mb-2">Expired Date</label>
                    <input
                      type="date"
                      value={editForm.expiredDate}
                      onChange={e => editForm.setExpiredDate(e.target.value)}
                      className="w-full bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => editForm.closeModal()}
                  disabled={updateStockMutation.isPending}
                  className="flex-1 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  onClick={confirmEdit}
                  disabled={updateStockMutation.isPending || !editForm.email.trim()}
                  className="flex-1 px-4 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-xl font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {updateStockMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Simpan
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
