'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import {
    Calendar,
    DollarSign,
    Edit3,
    ExternalLink,
    Eye,
    EyeOff,
    Loader2,
    Package,
    Star,
    Store,
    Trash2,
    TrendingUp,
    Users,
    X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { isOrderDeliverable, isPaymentCompleted } from '@/lib/constants'
import { formatCurrency, formatNumber } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'

type ProductStatus = 'active' | 'inactive'
type ProductType = 'digital' | 'physical'

interface Product {
    id: string
    name: string
    description: string
    price: number
    image_url?: string
    status: ProductStatus
    product_type: ProductType
    store_id: string
    created_at: string
    updated_at: string
    stores: {
        name: string
        user_id: string
    }
}

interface ProductStats {
    totalSales: number
    totalRevenue: number
    totalCustomers: number
    averageRating: number
}

interface ProductPreviewModalProps {
    isOpen: boolean
    onClose: () => void
    productId: string
    onEdit?: (product: Product) => void
    onDelete?: (productId: string) => void
}

interface StoreRelation {
    name?: string | null
    user_id?: string | null
}

interface ProductRow {
    id: string
    name?: string | null
    description?: string | null
    price?: number | string | null
    image_url?: string | null
    status?: string | null
    product_type?: string | null
    store_id?: string | null
    created_at: string
    updated_at: string
    stores?: StoreRelation | StoreRelation[] | null
}

interface OrderItemRow {
    total?: number | string | null
    order_id?: string | null
}

interface OrderStatusRow {
    id?: string | null
    telegram_user_id?: number | null
    payment_status?: string | null
    status?: string | null
}

const EMPTY_STATS: ProductStats = {
    totalSales: 0,
    totalRevenue: 0,
    totalCustomers: 0,
    averageRating: 0,
}

const formatErrorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Terjadi kesalahan')

const toNumber = (value: unknown): number => {
    const parsedValue = Number(value)
    return Number.isFinite(parsedValue) ? parsedValue : 0
}

const isProductStatus = (value: unknown): value is ProductStatus => value === 'active' || value === 'inactive'

const isProductType = (value: unknown): value is ProductType => value === 'digital' || value === 'physical'

const normalizeStoreRelation = (stores: ProductRow['stores']): StoreRelation => {
    if (Array.isArray(stores)) {
        return stores[0] ?? {}
    }
    return stores ?? {}
}

const normalizeProduct = (product: ProductRow): Product => {
    const store = normalizeStoreRelation(product.stores)
    return {
        id: product.id,
        name: product.name?.trim() || 'Produk Tanpa Nama',
        description: product.description?.trim() || '',
        price: toNumber(product.price),
        image_url: product.image_url || undefined,
        status: isProductStatus(product.status) ? product.status : 'inactive',
        product_type: isProductType(product.product_type) ? product.product_type : 'physical',
        store_id: product.store_id || '',
        created_at: product.created_at,
        updated_at: product.updated_at,
        stores: {
            name: store.name?.trim() || '-',
            user_id: store.user_id || '',
        },
    }
}

const calculateAverageRating = (ordersWithStatus: OrderStatusRow[]): number => {
    if (ordersWithStatus.length === 0) {
        return 0
    }

    const completedOrders = ordersWithStatus.filter(
        (order) => order.payment_status === 'paid' && order.status === 'completed',
    ).length

    const completionRate = completedOrders / ordersWithStatus.length
    if (completionRate >= 1) return 5
    if (completionRate >= 0.9) return 4.5
    if (completionRate >= 0.8) return 4
    if (completionRate >= 0.7) return 3.5
    if (completionRate >= 0.6) return 3
    return Math.max(1, completionRate * 5)
}

const isSuccessfulOrder = (order: OrderStatusRow): boolean => {
    const paymentStatus = String(order.payment_status || '').toLowerCase()
    const orderStatus = String(order.status || '').toLowerCase()

    return isPaymentCompleted(paymentStatus) || isOrderDeliverable(orderStatus)
}

export function ProductPreviewModal({
    isOpen,
    onClose,
    productId,
    onEdit,
    onDelete,
}: ProductPreviewModalProps) {
    const { user } = useAuth()
    const supabase = useMemo(() => createClientComponentSupabase(), [])

    const [product, setProduct] = useState<Product | null>(null)
    const [stats, setStats] = useState<ProductStats>(EMPTY_STATS)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetchProductDetail = useCallback(async () => {
        if (!productId) {
            setError('Product ID tidak valid')
            setIsLoading(false)
            return
        }

        try {
            setIsLoading(true)
            setError(null)

            if (!user?.id) {
                throw new Error('User tidak terautentikasi')
            }

            const { data: productData, error: productError } = await supabase
                .from('products')
                .select(
                    `
          id,
          name,
          description,
          price,
          image_url,
          status,
          product_type,
          store_id,
          created_at,
          updated_at,
          stores!inner(name, user_id)
        `,
                )
                .eq('id', productId)
                .eq('stores.user_id', user.id)
                .single()

            if (productError) {
                throw new Error(productError.message)
            }

            if (!productData) {
                throw new Error('Product tidak ditemukan')
            }

            setProduct(normalizeProduct(productData as ProductRow))

            const { data: orderItems } = await supabase.from('order_items').select('total, order_id').eq('product_id', productId)

            const normalizedOrderItems = (orderItems ?? []) as OrderItemRow[]
            const orderIds = Array.from(
                new Set(
                    normalizedOrderItems
                        .map((item) => item.order_id)
                        .filter((orderId): orderId is string => Boolean(orderId)),
                ),
            )

            let totalSales = 0
            let totalRevenue = 0
            let totalCustomers = 0
            let averageRating = 0

            if (orderIds.length > 0) {
                const { data: ordersData } = await supabase
                    .from('orders')
                    .select('id, telegram_user_id, payment_status, status')
                    .in('id', orderIds)

                const normalizedOrdersData = (ordersData ?? []) as OrderStatusRow[]
                const successfulOrders = normalizedOrdersData.filter((order) => isSuccessfulOrder(order))
                const successfulOrderIds = new Set(
                    successfulOrders
                        .map((order) => order.id)
                        .filter((orderId): orderId is string => Boolean(orderId)),
                )

                totalSales = normalizedOrderItems.filter(
                    (item) => Boolean(item.order_id) && successfulOrderIds.has(item.order_id as string),
                ).length

                totalRevenue = normalizedOrderItems.reduce((sum, item) => {
                    if (!item.order_id || !successfulOrderIds.has(item.order_id)) {
                        return sum
                    }

                    return sum + toNumber(item.total)
                }, 0)

                totalCustomers = new Set(successfulOrders.map((order) => order.telegram_user_id).filter(Boolean)).size
                averageRating = calculateAverageRating(normalizedOrdersData)
            }

            setStats({
                totalSales,
                totalRevenue,
                totalCustomers,
                averageRating,
            })
        } catch (fetchError) {
            setError(formatErrorMessage(fetchError))
            setProduct(null)
            setStats(EMPTY_STATS)
        } finally {
            setIsLoading(false)
        }
    }, [productId, supabase, user?.id])

    useEffect(() => {
        if (!isOpen) {
            return
        }
        void fetchProductDetail()
    }, [fetchProductDetail, isOpen])

    const handleToggleStatus = async () => {
        if (!product) {
            return
        }

        const newStatus: ProductStatus = product.status === 'active' ? 'inactive' : 'active'

        try {
            const { error: updateError } = await supabase.from('products').update({ status: newStatus }).eq('id', product.id)
            if (updateError) {
                throw new Error(updateError.message)
            }

            setProduct((previous) => (previous ? { ...previous, status: newStatus } : previous))
            toast.success(`Produk berhasil ${newStatus === 'active' ? 'diaktifkan' : 'dinonaktifkan'}`)
        } catch (updateError) {
            toast.error('Gagal mengubah status produk', {
                description: formatErrorMessage(updateError),
            })
        }
    }

    const handleDelete = async () => {
        if (!product) {
            return
        }

        const confirmed = window.confirm('Apakah Anda yakin ingin menghapus produk ini?')
        if (!confirmed) {
            return
        }

        try {
            const { error: deleteError } = await supabase.from('products').delete().eq('id', product.id)
            if (deleteError) {
                throw new Error(deleteError.message)
            }

            toast.success('Produk berhasil dihapus')
            onDelete?.(product.id)
            onClose()
        } catch (deleteError) {
            toast.error('Gagal menghapus produk', {
                description: formatErrorMessage(deleteError),
            })
        }
    }

    if (!isOpen) {
        return null
    }

    return createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <div className="bg-slate-800 rounded-xl sm:rounded-2xl border border-slate-600 w-full max-w-3xl min-h-[100vh] sm:min-h-0 sm:max-h-[85vh] overflow-y-auto flex flex-col my-2 sm:my-0">
                <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-600 flex-shrink-0 sticky top-0 bg-slate-800 z-10">
                    <h2 className="text-lg sm:text-xl font-semibold text-white">Detail Produk</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 text-white/60 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                        title="Tutup modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="flex-1">
                    {isLoading ? (
                        <div className="flex items-center justify-center py-12 sm:py-20">
                            <div className="text-center">
                                <Loader2 className="w-6 h-6 sm:w-8 sm:h-8 text-blue-400 animate-spin mx-auto mb-4" />
                                <p className="text-white/70 text-sm sm:text-base">Memuat detail produk...</p>
                            </div>
                        </div>
                    ) : error ? (
                        <div className="flex items-center justify-center py-12 sm:py-20">
                            <div className="text-center px-4">
                                <div className="w-12 h-12 sm:w-16 sm:h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <X className="w-6 h-6 sm:w-8 sm:h-8 text-red-400" />
                                </div>
                                <h3 className="text-red-400 font-semibold mb-2 text-sm sm:text-base">Error</h3>
                                <p className="text-red-300 text-sm">{error}</p>
                                <button
                                    type="button"
                                    onClick={() => void fetchProductDetail()}
                                    className="mt-4 px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg transition-colors text-sm"
                                >
                                    Coba Lagi
                                </button>
                            </div>
                        </div>
                    ) : product ? (
                        <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:justify-end">
                                <button
                                    type="button"
                                    onClick={handleToggleStatus}
                                    className={`px-3 sm:px-4 py-2 rounded-lg font-medium text-xs sm:text-sm transition-all duration-300 flex items-center justify-center gap-2 ${product.status === 'active'
                                            ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400'
                                            : 'bg-green-500/20 hover:bg-green-500/30 text-green-400'
                                        }`}
                                >
                                    {product.status === 'active' ? (
                                        <>
                                            <EyeOff className="w-4 h-4" />
                                            <span className="hidden sm:inline">Nonaktifkan</span>
                                            <span className="sm:hidden">Nonaktif</span>
                                        </>
                                    ) : (
                                        <>
                                            <Eye className="w-4 h-4" />
                                            <span className="hidden sm:inline">Aktifkan</span>
                                            <span className="sm:hidden">Aktif</span>
                                        </>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        onEdit?.(product)
                                        onClose()
                                    }}
                                    className="px-3 sm:px-4 py-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg font-medium text-xs sm:text-sm transition-all duration-300 flex items-center justify-center gap-2"
                                >
                                    <Edit3 className="w-4 h-4" />
                                    Edit
                                </button>

                                <button
                                    type="button"
                                    onClick={handleDelete}
                                    className="px-3 sm:px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg font-medium text-xs sm:text-sm transition-all duration-300 flex items-center justify-center gap-2"
                                >
                                    <Trash2 className="w-4 h-4" />
                                    Hapus
                                </button>

                                <button
                                    type="button"
                                    onClick={() => window.open(`/dashboard/products/${product.id}`, '_blank')}
                                    className="px-3 sm:px-4 py-2 bg-slate-600/50 hover:bg-slate-600/70 text-white rounded-lg font-medium text-xs sm:text-sm transition-all duration-300 flex items-center justify-center gap-2"
                                >
                                    <ExternalLink className="w-4 h-4" />
                                    <span className="hidden sm:inline">Buka di Tab Baru</span>
                                    <span className="sm:hidden">Tab Baru</span>
                                </button>
                            </div>

                            <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl sm:rounded-2xl p-4 sm:p-6">
                                <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
                                    <div className="w-full lg:w-1/3">
                                        <div className="aspect-square bg-slate-800/50 rounded-lg sm:rounded-xl flex items-center justify-center border border-slate-600/30">
                                            {product.image_url ? (
                                                <Image
                                                    src={product.image_url}
                                                    alt={product.name}
                                                    width={300}
                                                    height={300}
                                                    className="w-full h-full object-contain rounded-lg sm:rounded-xl"
                                                />
                                            ) : (
                                                <Package className="w-16 h-16 sm:w-24 sm:h-24 text-white/30" />
                                            )}
                                        </div>
                                    </div>

                                    <div className="w-full lg:w-2/3 space-y-3 sm:space-y-4">
                                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
                                            <div className="flex-1">
                                                <h2 className="text-xl sm:text-2xl font-bold text-white mb-2">{product.name}</h2>
                                                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs sm:text-sm text-white/70">
                                                    <div className="flex items-center gap-1">
                                                        <Store className="w-3 h-3 sm:w-4 sm:h-4" />
                                                        <span>{product.stores.name}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1">
                                                        <Calendar className="w-3 h-3 sm:w-4 sm:h-4" />
                                                        <span>Dibuat {new Date(product.created_at).toLocaleDateString('id-ID')}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="text-left sm:text-right">
                                                <div className="text-2xl sm:text-3xl font-bold text-white">{formatCurrency(product.price)}</div>
                                                <div
                                                    className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1 rounded-full text-xs font-medium mt-1 ${product.status === 'active' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                                                        }`}
                                                >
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
                                            <h3 className="text-white font-medium mb-2 text-sm sm:text-base">Deskripsi</h3>
                                            <p className="text-white/70 leading-relaxed text-sm sm:text-base">
                                                {product.description || 'Tidak ada deskripsi'}
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-2 sm:gap-4">
                                            <div
                                                className={`px-2 sm:px-3 py-1 rounded-full text-xs font-medium ${product.product_type === 'digital'
                                                        ? 'bg-purple-500/20 text-purple-400'
                                                        : 'bg-blue-500/20 text-blue-400'
                                                    }`}
                                            >
                                                {product.product_type === 'digital' ? 'Digital' : 'Physical'}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
                                <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6">
                                    <div className="flex items-center justify-between mb-2 sm:mb-4">
                                        <div className="p-2 sm:p-3 bg-green-500/20 rounded-lg sm:rounded-xl">
                                            <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-green-400" />
                                        </div>
                                        <span className="text-xs text-white/50">Total</span>
                                    </div>
                                    <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1">{formatNumber(stats.totalSales)}</div>
                                    <div className="text-xs sm:text-sm text-white/70">Penjualan</div>
                                </div>

                                <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6">
                                    <div className="flex items-center justify-between mb-2 sm:mb-4">
                                        <div className="p-2 sm:p-3 bg-blue-500/20 rounded-lg sm:rounded-xl">
                                            <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-blue-400" />
                                        </div>
                                        <span className="text-xs text-white/50">Total</span>
                                    </div>
                                    <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1">{formatCurrency(stats.totalRevenue)}</div>
                                    <div className="text-xs sm:text-sm text-white/70">Revenue</div>
                                </div>

                                <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6">
                                    <div className="flex items-center justify-between mb-2 sm:mb-4">
                                        <div className="p-2 sm:p-3 bg-purple-500/20 rounded-lg sm:rounded-xl">
                                            <Users className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-purple-400" />
                                        </div>
                                        <span className="text-xs text-white/50">Unique</span>
                                    </div>
                                    <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1">{formatNumber(stats.totalCustomers)}</div>
                                    <div className="text-xs sm:text-sm text-white/70">Customers</div>
                                </div>

                                <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6">
                                    <div className="flex items-center justify-between mb-2 sm:mb-4">
                                        <div className="p-2 sm:p-3 bg-yellow-500/20 rounded-lg sm:rounded-xl">
                                            <Star className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-yellow-400" />
                                        </div>
                                        <span className="text-xs text-white/50">Avg</span>
                                    </div>
                                    <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1">{stats.averageRating.toFixed(1)}</div>
                                    <div className="text-xs sm:text-sm text-white/70">Rating</div>
                                </div>
                            </div>
                        </div>
                    ) : null}
                </div>
            </div>
        </div>,
        document.body,
    )
}