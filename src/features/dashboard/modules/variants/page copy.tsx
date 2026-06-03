'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
    Plus,
    Search,
    Edit3,
    Trash2,
    Eye,
    EyeOff,
    ChevronLeft,
    ChevronRight,
    Layers,
    Upload,
    Loader2,
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/auth'

import {
    useVariants,
    useCreateVariant,
    useUpdateVariant,
    useDeleteVariant,
    useToggleVariantStatus,
    useUserStores,
    useDigitalProducts
} from '@/features/variants/hooks/useVariants'
import { Variant, BulkPricingTier } from '@/features/variants/types'

export default function VariantsPage() {
    const { user } = useAuth();
    const router = useRouter()
    const formRef = useRef<HTMLDivElement>(null)

    // Pagination
    const [page, setPage] = useState(1)
    const [limit, setLimit] = useState(10)

    // Edit state
    const [editingVariant, setEditingVariant] = useState<Variant | null>(null)
    const [showAddForm, setShowAddForm] = useState(false)

    // Form state
    const [formData, setFormData] = useState({
        product_id: '',
        name: '',
        description: '',
        price: 0,
        sort_order: 0,
        min_order: 1,
        is_active: true,
        bulk_pricing: [] as BulkPricingTier[],
        telegram_note: ''
    })

    // Search & Filter state
    const [selectedStore, setSelectedStore] = useState<string>('all')
    const [selectedProduct, setSelectedProduct] = useState<string>('all')
    const [searchTerm, setSearchTerm] = useState('')
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')

    // Delete modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false)
    const [deleteVariantId, setDeleteVariantId] = useState<string | null>(null)

    // React Query Hooks - Stores & Products
    const { data: stores = [] } = useUserStores(user?.id)
    const { data: products = [] } = useDigitalProducts(user?.id, selectedStore !== 'all' ? selectedStore : undefined)

    // React Query Hooks - Variants
    const { data: variantsData, isLoading: isLoadingVariants } = useVariants({
        page,
        limit,
        store_id: selectedStore !== 'all' ? selectedStore : undefined,
        product_id: selectedProduct !== 'all' ? selectedProduct : undefined,
        search: debouncedSearchTerm || undefined,
    })

    // Derived state
    const variants = variantsData?.data || []
    const total = variantsData?.pagination?.total || 0
    const totalPages = Math.ceil(total / limit)
    const stats = variantsData?.stats || { totalVariants: 0, totalStock: 0, totalSold: 0, activeVariants: 0 }
    const loading = isLoadingVariants

    // Mutations
    const createVariantMutation = useCreateVariant()
    const updateVariantMutation = useUpdateVariant()
    const deleteVariantMutation = useDeleteVariant()
    const toggleStatusMutation = useToggleVariantStatus()

    // Reset product when store changes
    useEffect(() => {
        setSelectedProduct('all')
    }, [selectedStore])

    // Debounce search term (300ms delay)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearchTerm(searchTerm)
        }, 300)
        return () => clearTimeout(timer)
    }, [searchTerm])

    // Reset page when filter changes
    useEffect(() => {
        setPage(1)
    }, [selectedStore, selectedProduct, debouncedSearchTerm])

    // Handle form submit
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        try {
            const payload = {
                name: formData.name,
                description: formData.description,
                price: formData.price,
                sort_order: formData.sort_order,
                min_order: formData.min_order,
                is_active: formData.is_active,
                bulk_pricing: formData.bulk_pricing,
                telegram_note: formData.telegram_note
            }

            if (editingVariant) {
                await updateVariantMutation.mutateAsync({
                    id: editingVariant.id,
                    ...payload
                })
            } else {
                if (!formData.product_id) {
                    toast.error('Pilih produk terlebih dahulu')
                    return
                }

                await createVariantMutation.mutateAsync({
                    product_id: formData.product_id,
                    ...payload
                })
            }

            // Reset form
            setShowAddForm(false)
            setEditingVariant(null)
            setFormData({
                product_id: '',
                name: '',
                description: '',
                price: 0,
                sort_order: 0,
                min_order: 1,
                is_active: true,
                bulk_pricing: [],
                telegram_note: ''
            })
        } catch (err) {
            console.error('Error saving variant:', err)
            // Toast handled by mutation
        }
    }

    // Open delete modal
    const openDeleteModal = (variantId: string) => {
        setDeleteVariantId(variantId)
        setShowDeleteModal(true)
    }

    // Confirm delete
    const confirmDelete = async () => {
        if (!deleteVariantId) return

        try {
            await deleteVariantMutation.mutateAsync(deleteVariantId)
            setShowDeleteModal(false)
        } catch (err) {
            console.error('Error deleting variant:', err)
            // Toast handled by mutation
        }
    }

    // Toggle status
    const toggleStatus = async (variant: Variant) => {
        try {
            await toggleStatusMutation.mutateAsync({
                id: variant.id,
                is_active: !variant.is_active
            })
        } catch (err) {
            console.error('Error toggling status:', err)
            // Toast handled by mutation
        }
    }

    // Edit variant
    const handleEdit = (variant: Variant) => {
        setEditingVariant(variant)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const metadata = (variant as any).metadata || {}
        setFormData({
            product_id: variant.product_id,
            name: variant.name,
            description: variant.description || '',
            price: variant.price,
            sort_order: variant.sort_order || 0,
            min_order: variant.min_order || 1,
            is_active: variant.is_active,
            bulk_pricing: variant.bulk_pricing || [],
            telegram_note: metadata.telegram_note || ''
        })
        setShowAddForm(true)
        // Auto scroll to form on mobile
        setTimeout(() => {
            formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 100)
    }

    return (
        <>
            <div className="p-4 sm:p-6 space-y-6">
                {/* Header */}
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                    <div>
                        <div className="flex items-center gap-3">
                            <div>
                                <h1 className="text-2xl sm:text-3xl font-bold text-white">Kelola Variants</h1>
                                <p className="text-white/70 text-sm">Atur varian produk, harga, dan bulk pricing</p>
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={() => {
                            setEditingVariant(null)
                            setFormData({
                                product_id: selectedProduct !== 'all' ? selectedProduct : '',
                                name: '',
                                description: '',
                                price: 0,
                                sort_order: 0,
                                min_order: 1,
                                is_active: true,
                                bulk_pricing: [],
                                telegram_note: ''
                            })
                            setShowAddForm(true)
                        }}
                        className="flex items-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-4 py-2 rounded-xl font-medium transition-all"
                    >
                        <Plus className="w-4 h-4" />
                        Tambah Variant
                    </button>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-slate-700/40 border border-slate-600/50 rounded-xl p-4">
                        <p className="text-white/50 text-sm">Total Variant</p>
                        <p className="text-2xl font-bold text-white">{stats.totalVariants}</p>
                    </div>
                    <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
                        <p className="text-green-400/70 text-sm">Total Stok</p>
                        <p className="text-2xl font-bold text-green-400">{stats.totalStock}</p>
                    </div>
                    <div className="bg-slate-700/40 border border-slate-600/50 rounded-xl p-4">
                        <p className="text-white/50 text-sm">Total Terjual</p>
                        <p className="text-2xl font-bold text-white">{stats.totalSold}</p>
                    </div>
                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
                        <p className="text-blue-400/70 text-sm">Variant Aktif</p>
                        <p className="text-2xl font-bold text-blue-400">{stats.activeVariants}</p>
                    </div>
                </div>

                {/* Filters */}
                <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4">
                    {/* Search - Full width */}
                    <div className="relative mb-3">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                        <input
                            type="text"
                            placeholder="Cari variant..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                    </div>

                    {/* Filter Grid - responsive */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        {/* Store Filter */}
                        <select
                            value={selectedStore}
                            onChange={(e) => setSelectedStore(e.target.value)}
                            className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                        >
                            <option value="all">Semua Store</option>
                            {stores.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>

                        {/* Product Filter */}
                        <select
                            value={selectedProduct}
                            onChange={(e) => setSelectedProduct(e.target.value)}
                            className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                        >
                            <option value="all">Semua Produk</option>
                            {products.map(p => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                        </select>

                        {/* Items per page */}
                        <select
                            value={limit}
                            onChange={(e) => {
                                setLimit(Number(e.target.value))
                                setPage(1)
                            }}
                            className="bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                        >
                            <option value={10}>10/hal</option>
                            <option value={25}>25/hal</option>
                            <option value={50}>50/hal</option>
                            <option value={100}>100/hal</option>
                        </select>
                    </div>
                </div>

                {/* Add/Edit Form */}
                {showAddForm && (
                    <div ref={formRef} className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
                        <h3 className="text-lg font-semibold text-white mb-4">
                            {editingVariant ? 'Edit Variant' : 'Tambah Variant Baru'}
                        </h3>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {/* Row 1: Product & Name */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Product Select */}
                                {!editingVariant && (
                                    <div>
                                        <label className="block text-white/70 text-sm mb-1">Produk *</label>
                                        <select
                                            value={formData.product_id}
                                            onChange={(e) => setFormData({ ...formData, product_id: e.target.value })}
                                            className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                            required
                                        >
                                            <option value="">Pilih Produk</option>
                                            {products.map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                {/* Name */}
                                <div className={editingVariant ? 'md:col-span-2' : ''}>
                                    <label className="block text-white/70 text-sm mb-1">Nama Variant *</label>
                                    <input
                                        type="text"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        placeholder="e.g., 1 profile 1 user 30 hari"
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                        required
                                    />
                                </div>
                            </div>

                            {/* Description */}
                            <div>
                                <label className="block text-white/70 text-sm mb-1">Deskripsi</label>
                                <textarea
                                    value={formData.description}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    placeholder="Deskripsi variant (opsional)"
                                    rows={2}
                                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                />
                            </div>

                            {/* Row 2: Price */}
                            <div>
                                <label className="block text-white/70 text-sm mb-1">Harga *</label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        value={formData.price}
                                        onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
                                        placeholder="50000"
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5 pr-12"
                                        required
                                    />
                                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-white/50">Rp</span>
                                </div>
                            </div>

                            {/* Row 3: Sort Order & Status */}
                            <div className="grid grid-cols-2 gap-4">
                                {/* Sort Order */}
                                <div>
                                    <label className="block text-white/70 text-sm mb-1">Urutan</label>
                                    <input
                                        type="number"
                                        value={formData.sort_order}
                                        onChange={(e) => setFormData({ ...formData, sort_order: Number(e.target.value) })}
                                        min={0}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                    />
                                </div>

                                {/* Status */}
                                <div>
                                    <label className="block text-white/70 text-sm mb-1">Status</label>
                                    <select
                                        value={formData.is_active ? 'active' : 'inactive'}
                                        onChange={(e) => setFormData({ ...formData, is_active: e.target.value === 'active' })}
                                        className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                    >
                                        <option value="active">Aktif</option>
                                        <option value="inactive">Nonaktif</option>
                                    </select>
                                </div>
                            </div>

                            {/* Min Order */}
                            <div>
                                <label className="block text-white/70 text-sm mb-1">Minimal Order (Opsional)</label>
                                <input
                                    type="number"
                                    value={formData.min_order}
                                    onChange={(e) => setFormData({ ...formData, min_order: Number(e.target.value) })}
                                    min={1}
                                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                />
                                <p className="text-white/40 text-xs mt-1">Jumlah minimal yang harus dipesan (default: 1)</p>
                            </div>

                            {/* Bulk Pricing */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label className="block text-white/70 text-sm">Bulk Pricing (Opsional)</label>
                                    <button
                                        type="button"
                                        onClick={() => setFormData({
                                            ...formData,
                                            bulk_pricing: [...formData.bulk_pricing, { min_qty: 10, price: 0 }]
                                        })}
                                        className="text-blue-400 hover:text-blue-300 text-sm font-medium flex items-center gap-1"
                                    >
                                        <Plus className="w-3 h-3" />
                                        Tambah Tier
                                    </button>
                                </div>

                                {formData.bulk_pricing.length === 0 ? (
                                    <div className="bg-slate-800/30 border border-slate-600/30 rounded-xl p-4">
                                        <p className="text-yellow-400/80 text-sm flex items-center gap-2">
                                            <span className="text-lg"></span>
                                            Klik &quot;Tambah Tier&quot; untuk memberikan diskon berdasarkan jumlah pembelian.
                                        </p>
                                        <p className="text-white/40 text-xs mt-1">Contoh: 10+ item = Rp 800, 50+ item = Rp 700</p>
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {formData.bulk_pricing.map((tier, index) => (
                                            <div key={index} className="flex items-center gap-3 bg-slate-800/30 rounded-xl p-3">
                                                <div className="flex-1 grid grid-cols-2 gap-3">
                                                    <div>
                                                        <label className="block text-white/40 text-xs mb-1">Min. Qty</label>
                                                        <input
                                                            type="number"
                                                            value={tier.min_qty}
                                                            onChange={(e) => {
                                                                const newBulk = [...formData.bulk_pricing]
                                                                newBulk[index].min_qty = Number(e.target.value)
                                                                setFormData({ ...formData, bulk_pricing: newBulk })
                                                            }}
                                                            min={2}
                                                            className="w-full bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-white/40 text-xs mb-1">Harga per Item</label>
                                                        <input
                                                            type="number"
                                                            value={tier.price}
                                                            onChange={(e) => {
                                                                const newBulk = [...formData.bulk_pricing]
                                                                newBulk[index].price = Number(e.target.value)
                                                                setFormData({ ...formData, bulk_pricing: newBulk })
                                                            }}
                                                            min={0}
                                                            className="w-full bg-slate-700/50 border border-slate-600/50 text-white rounded-lg px-3 py-2 text-sm"
                                                        />
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const newBulk = formData.bulk_pricing.filter((_, i) => i !== index)
                                                        setFormData({ ...formData, bulk_pricing: newBulk })
                                                    }}
                                                    className="p-2 hover:bg-red-500/20 rounded-lg transition-colors"
                                                >
                                                    <Trash2 className="w-4 h-4 text-red-400" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Telegram Note */}
                            <div>
                                <label className="block text-white/70 text-sm mb-1">Catatan untuk Telegram Biasanya berupa S&K (Opsional)</label>
                                <textarea
                                    value={formData.telegram_note}
                                    onChange={(e) => setFormData({ ...formData, telegram_note: e.target.value })}
                                    placeholder="Catatan yang akan dikirim ke pelanggan via Telegram (opsional)"
                                    rows={3}
                                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-2.5"
                                />
                            </div>

                            {/* Actions */}
                            <div className="flex gap-3 pt-2">
                                <button
                                    type="submit"
                                    className="bg-blue-500 hover:bg-blue-600 text-white px-6 py-2 rounded-xl font-medium transition-colors"
                                >
                                    {editingVariant ? 'Update' : 'Simpan'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAddForm(false)
                                        setEditingVariant(null)
                                    }}
                                    className="bg-slate-600 hover:bg-slate-500 text-white px-6 py-2 rounded-xl font-medium transition-colors"
                                >
                                    Batal
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* Variants Table */}
                <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl overflow-hidden">
                    {loading ? (
                        <div className="flex items-center justify-center py-12">
                            <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                        </div>
                    ) : variants.length === 0 ? (
                        <div className="text-center py-12">
                            <Layers className="w-12 h-12 mx-auto text-white/30 mb-3" />
                            <p className="text-white/50">Tidak ada variant ditemukan</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-slate-800/50">
                                    <tr>
                                        <th className="text-left text-white/70 text-sm font-medium px-4 py-3">Produk</th>
                                        <th className="text-left text-white/70 text-sm font-medium px-4 py-3">Variant</th>
                                        <th className="text-left text-white/70 text-sm font-medium px-4 py-3">Harga</th>
                                        <th className="text-left text-white/70 text-sm font-medium px-4 py-3">Stok</th>
                                        <th className="text-left text-white/70 text-sm font-medium px-4 py-3">Terjual</th>
                                        <th className="text-left text-white/70 text-sm font-medium px-4 py-3">Status</th>
                                        <th className="text-right text-white/70 text-sm font-medium px-4 py-3">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-600/30">
                                    {variants.map((variant) => (
                                        <tr key={variant.id} className="hover:bg-slate-700/30 transition-colors">
                                            <td className="px-4 py-3">
                                                <span className="text-white/80 text-sm">
                                                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                                                    {(variant as any).products?.name || '-'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="max-w-[200px]">
                                                    <p className="text-white font-medium truncate">{variant.name}</p>
                                                    {variant.description && (
                                                        <p className="text-white/50 text-xs truncate" title={variant.description}>
                                                            {variant.description}
                                                        </p>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="text-green-400 font-medium">
                                                    {formatCurrency(variant.price)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className={`text-sm ${variant.stock_quantity > 0 ? 'text-green-400' : 'text-red-400'}`}>
                                                    {variant.stock_quantity} unit
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="text-sm text-white/50">
                                                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                                                    {(variant as any).sold_count || 0} unit
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <button
                                                    onClick={() => toggleStatus(variant)}
                                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium cursor-pointer hover:opacity-80 transition-opacity ${variant.is_active
                                                        ? 'bg-green-500/20 text-green-400'
                                                        : 'bg-gray-500/20 text-gray-400'
                                                        }`}
                                                    title={variant.is_active ? 'Klik untuk nonaktifkan' : 'Klik untuk aktifkan'}
                                                >
                                                    {variant.is_active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                                    {variant.is_active ? 'Aktif' : 'Nonaktif'}
                                                </button>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex items-center justify-end gap-2">
                                                    <button
                                                        onClick={() => handleEdit(variant)}
                                                        className="p-2 hover:bg-slate-600/50 rounded-lg transition-colors"
                                                        title="Edit"
                                                    >
                                                        <Edit3 className="w-4 h-4 text-blue-400" />
                                                    </button>
                                                    <button
                                                        onClick={() => router.push(`/dashboard/stock?product=${variant.product_id}&variant=${variant.id}`)}
                                                        className="p-2 hover:bg-slate-600/50 rounded-lg transition-colors"
                                                        title="Import Stok"
                                                    >
                                                        <Upload className="w-4 h-4 text-green-400" />
                                                    </button>
                                                    <button
                                                        onClick={() => openDeleteModal(variant.id)}
                                                        className="p-2 hover:bg-red-500/20 rounded-lg transition-colors"
                                                        title="Hapus"
                                                    >
                                                        <Trash2 className="w-4 h-4 text-red-400" />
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
                    {!loading &&
                        total > 0 &&
                        (() => {
                            const getPageNumbers = () => {
                                const pages: (number | string)[] = []
                                const showPages = 5

                                if (totalPages <= showPages + 2) {
                                    for (let i = 1; i <= totalPages; i++) pages.push(i)
                                } else {
                                    pages.push(1)

                                    if (page > 3) pages.push('...')

                                    const start = Math.max(2, page - 1)
                                    const end = Math.min(totalPages - 1, page + 1)
                                    for (let i = start; i <= end; i++) pages.push(i)

                                    if (page < totalPages - 2) pages.push('...')

                                    if (totalPages > 1) pages.push(totalPages)
                                }

                                return pages
                            }

                            return (
                                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-600/30">
                                    <span className="text-white/50 text-xs">
                                        {(page - 1) * limit + 1} - {Math.min(page * limit, total)} dari {total} variant
                                    </span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                                            disabled={page <= 1}
                                            className="p-1.5 hover:bg-slate-600/50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                        >
                                            <ChevronLeft className="w-4 h-4 text-white" />
                                        </button>

                                        {getPageNumbers().map((p, idx) =>
                                            typeof p === 'number' ? (
                                                <button
                                                    key={idx}
                                                    onClick={() => setPage(p)}
                                                    className={`min-w-[32px] h-8 px-2 text-xs rounded-lg transition-colors ${page === p ? 'bg-blue-500 text-white font-medium' : 'text-white/70 hover:bg-slate-600/50'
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
                                            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                            disabled={page >= totalPages}
                                            className="p-1.5 hover:bg-slate-600/50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                        >
                                            <ChevronRight className="w-4 h-4 text-white" />
                                        </button>
                                    </div>
                                </div>
                            )
                        })()}
                </div>
            </div>

            {/* Delete Confirmation Modal */}
            {showDeleteModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-slate-800 border border-slate-600 rounded-2xl p-6 w-full max-w-md">
                        <div className="flex items-center gap-3 mb-4">
                            <div className="p-3 bg-red-500/20 rounded-full">
                                <Trash2 className="w-6 h-6 text-red-400" />
                            </div>
                            <div>
                                <h3 className="text-lg font-semibold text-white">Konfirmasi Hapus</h3>
                                <p className="text-white/60 text-sm">Hapus variant ini?</p>
                            </div>
                        </div>

                        <p className="text-white/70 text-sm mb-6">
                            Variant yang dihapus tidak dapat dikembalikan. Stok yang terkait dengan variant ini juga akan terhapus.
                        </p>

                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowDeleteModal(false)}
                                disabled={deleteVariantMutation.isPending}
                                className="flex-1 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition-colors disabled:opacity-50"
                            >
                                Batal
                            </button>
                            <button
                                onClick={confirmDelete}
                                disabled={deleteVariantMutation.isPending}
                                className="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {deleteVariantMutation.isPending ? (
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
        </>
    )
}
