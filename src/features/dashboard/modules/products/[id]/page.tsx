'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { useParams, useRouter } from 'next/navigation'
import {
    ArrowLeft,
    Calendar,
    Copy,
    DollarSign,
    Download,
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
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/auth'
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

interface RecentOrder {
    id: string
    customer_name: string
    customer_telegram_id: number
    quantity: number
    total: number
    payment_status: string
    created_at: string
}

interface TopCustomer {
    customer_telegram_id: number
    customer_name: string
    total_orders: number
    total_spent: number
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

interface OrderRow {
    telegram_user_id?: number | null
    payment_status?: string | null
    status?: string | null
}

interface RecentOrderRelation {
    id?: string | null
    user_name?: string | null
    telegram_user_id?: number | null
    payment_status?: string | null
    created_at?: string | null
}

interface RecentOrderItemRow {
    id?: string | null
    quantity?: number | null
    total?: number | string | null
    orders?: RecentOrderRelation | RecentOrderRelation[] | null
}

const EMPTY_STATS: ProductStats = {
    totalSales: 0,
    totalRevenue: 0,
    totalCustomers: 0,
    averageRating: 0,
}

const PAYMENT_STATUS_CLASS: Record<string, string> = {
    paid: 'bg-green-500/20 text-green-400',
    pending: 'bg-yellow-500/20 text-yellow-400',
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

const normalizeOrderRelation = (orders: RecentOrderItemRow['orders']): RecentOrderRelation => {
    if (Array.isArray(orders)) {
        return orders[0] ?? {}
    }
    return orders ?? {}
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

const calculateAverageRating = (ordersWithStatus: OrderRow[]): number => {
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

const mapRecentOrders = (rows: RecentOrderItemRow[]): RecentOrder[] => {
    return rows.map((row) => {
        const order = normalizeOrderRelation(row.orders)
        const telegramId = toNumber(order.telegram_user_id)
        return {
            id: order.id || row.id || crypto.randomUUID(),
            customer_name: order.user_name?.trim() || `User ${telegramId || 'Unknown'}`,
            customer_telegram_id: telegramId,
            quantity: toNumber(row.quantity),
            total: toNumber(row.total),
            payment_status: order.payment_status || 'pending',
            created_at: order.created_at || new Date().toISOString(),
        }
    })
}

const mapTopCustomers = (rows: RecentOrderItemRow[]): TopCustomer[] => {
    const customerMap = new Map<number, { customer_name: string; total_orders: number; total_spent: number }>()

    rows.forEach((row) => {
        const order = normalizeOrderRelation(row.orders)
        const customerId = toNumber(order.telegram_user_id)
        if (customerId <= 0) {
            return
        }

        const current = customerMap.get(customerId) ?? {
            customer_name: order.user_name?.trim() || `User ${customerId}`,
            total_orders: 0,
            total_spent: 0,
        }

        current.total_orders += 1
        current.total_spent += toNumber(row.total)
        customerMap.set(customerId, current)
    })

    return Array.from(customerMap.entries())
        .map(([customer_telegram_id, data]) => ({
            customer_telegram_id,
            ...data,
        }))
        .sort((a, b) => b.total_spent - a.total_spent)
        .slice(0, 5)
}

export default function ProductDetailPage() {
    const { user } = useAuth()
    const params = useParams()
    const router = useRouter()
    const supabase = useMemo(() => createClientComponentSupabase(), [])

    const productId = typeof params.id === 'string' ? params.id : ''

    const [product, setProduct] = useState<Product | null>(null)
    const [stats, setStats] = useState<ProductStats>(EMPTY_STATS)
    const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([])
    const [topCustomers, setTopCustomers] = useState<TopCustomer[]>([])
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

            const normalizedProduct = normalizeProduct(productData as ProductRow)
            setProduct(normalizedProduct)

            const [{ count: salesCount }, { data: orderItems }, { data: recentOrdersData }] = await Promise.all([
                supabase.from('order_items').select('*', { count: 'exact', head: true }).eq('product_id', productId),
                supabase.from('order_items').select('total, order_id').eq('product_id', productId),
                supabase
                    .from('order_items')
                    .select(
                        `
            id,
            quantity,
            total,
            orders!inner(
              id,
              user_name,
              telegram_user_id,
              payment_status,
              created_at
            )
          `,
                    )
                    .eq('product_id', productId)
                    .order('created_at', { ascending: false })
                    .limit(10),
            ])

            const normalizedOrderItems = (orderItems ?? []) as OrderItemRow[]
            const orderIds = Array.from(
                new Set(
                    normalizedOrderItems
                        .map((item) => item.order_id)
                        .filter((orderId): orderId is string => Boolean(orderId)),
                ),
            )

            let uniqueCustomers = 0
            let averageRating = 0

            if (orderIds.length > 0) {
                const [{ data: ordersData }, { data: ordersWithStatus }] = await Promise.all([
                    supabase.from('orders').select('telegram_user_id').in('id', orderIds),
                    supabase.from('orders').select('payment_status, status').in('id', orderIds),
                ])

                const normalizedOrdersData = (ordersData ?? []) as OrderRow[]
                uniqueCustomers = new Set(normalizedOrdersData.map((order) => order.telegram_user_id).filter(Boolean)).size

                averageRating = calculateAverageRating((ordersWithStatus ?? []) as OrderRow[])
            }

            setStats({
                totalSales: salesCount ?? 0,
                totalRevenue: normalizedOrderItems.reduce((sum, item) => sum + toNumber(item.total), 0),
                totalCustomers: uniqueCustomers,
                averageRating,
            })

            const normalizedRecentOrdersData = (recentOrdersData ?? []) as RecentOrderItemRow[]
            setRecentOrders(mapRecentOrders(normalizedRecentOrdersData))
            setTopCustomers(mapTopCustomers(normalizedRecentOrdersData))
        } catch (fetchError) {
            setError(formatErrorMessage(fetchError))
        } finally {
            setIsLoading(false)
        }
    }, [productId, supabase, user?.id])

    useEffect(() => {
        void fetchProductDetail()
    }, [fetchProductDetail])

    const toggleProductStatus = async () => {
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
        } catch (updateStatusError) {
            toast.error('Gagal mengubah status produk', {
                description: formatErrorMessage(updateStatusError),
            })
        }
    }

    const deleteProduct = async () => {
        if (!product) {
            return
        }

        if (!window.confirm('Apakah Anda yakin ingin menghapus produk ini?')) {
            return
        }

        try {
            const { error: deleteError } = await supabase.from('products').delete().eq('id', product.id)
            if (deleteError) {
                throw new Error(deleteError.message)
            }

            toast.success('Produk berhasil dihapus')
            router.push('/dashboard/products')
        } catch (deleteProductError) {
            toast.error('Gagal menghapus produk', {
                description: formatErrorMessage(deleteProductError),
            })
        }
    }

    const copyProductId = async () => {
        if (!product?.id) {
            return
        }

        try {
            await navigator.clipboard.writeText(product.id)
            toast.success('Product ID berhasil disalin')
        } catch {
            toast.error('Gagal menyalin Product ID')
        }
    }

    if (isLoading) {
        return (
            <div className="p-6 flex items-center justify-center min-h-[400px]">
                <div className="flex items-center gap-3 text-white">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span>Memuat detail produk...</span>
                </div>
            </div>
        )
    }

    if (error || !product) {
        return (
            <div className="p-6">
                <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
                    <h3 className="text-red-400 font-medium mb-2">Error</h3>
                    <p className="text-white/70">{error || 'Produk tidak ditemukan'}</p>
                    <button
                        type="button"
                        onClick={() => router.push('/dashboard/products')}
                        className="mt-4 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors"
                    >
                        Kembali ke Products
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={() => router.push('/dashboard/products')}
                        className="p-2 bg-slate-700/50 hover:bg-slate-600/50 text-white rounded-lg transition-colors"
                        title="Kembali ke Products"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-white">Detail Produk</h1>
                        <p className="text-white/70">Kelola dan pantau performa produk Anda</p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={toggleProductStatus}
                        className={`px-4 py-2 rounded-lg font-medium text-sm transition-all duration-300 ${product.status === 'active'
                                ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400'
                                : 'bg-green-500/20 hover:bg-green-500/30 text-green-400'
                            }`}
                    >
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

                    <button
                        type="button"
                        onClick={() => router.push(`/dashboard/products/edit/${product.id}`)}
                        className="px-4 py-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg font-medium text-sm transition-all duration-300"
                    >
                        <Edit3 className="w-4 h-4 inline mr-2" />
                        Edit
                    </button>

                    <button
                        type="button"
                        onClick={deleteProduct}
                        className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg font-medium text-sm transition-all duration-300"
                    >
                        <Trash2 className="w-4 h-4 inline mr-2" />
                        Hapus
                    </button>
                </div>
            </div>

            <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
                <div className="flex flex-col lg:flex-row gap-6">
                    <div className="lg:w-1/3">
                        <div className="aspect-square bg-slate-800/50 rounded-xl flex items-center justify-center border border-slate-600/30">
                            {product.image_url ? (
                                <Image
                                    src={product.image_url}
                                    alt={product.name}
                                    width={300}
                                    height={300}
                                    className="w-full h-full object-contain rounded-xl"
                                />
                            ) : (
                                <Package className="w-24 h-24 text-white/30" />
                            )}
                        </div>
                    </div>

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
                                <div
                                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${product.status === 'active' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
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
                            <h3 className="text-white font-medium mb-2">Deskripsi</h3>
                            <p className="text-white/70 leading-relaxed">{product.description || 'Tidak ada deskripsi'}</p>
                        </div>

                        <div className="flex items-center gap-4">
                            <div
                                className={`px-3 py-1 rounded-full text-xs font-medium ${product.product_type === 'digital' ? 'bg-purple-500/20 text-purple-400' : 'bg-blue-500/20 text-blue-400'
                                    }`}
                            >
                                {product.product_type === 'digital' ? 'Digital' : 'Physical'}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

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
                                {recentOrders.map((order) => (
                                    <tr key={order.id} className="border-b border-slate-600/30">
                                        <td className="py-3">
                                            <div className="text-white font-medium">{order.customer_name}</div>
                                            <div className="text-white/50 text-sm">ID: {order.customer_telegram_id}</div>
                                        </td>
                                        <td className="py-3 text-white">{order.quantity}</td>
                                        <td className="py-3 text-white font-medium">{formatCurrency(order.total)}</td>
                                        <td className="py-3">
                                            <span
                                                className={`px-2 py-1 rounded-full text-xs font-medium ${PAYMENT_STATUS_CLASS[order.payment_status] || 'bg-red-500/20 text-red-400'
                                                    }`}
                                            >
                                                {order.payment_status}
                                            </span>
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

            <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
                <h3 className="text-xl font-bold text-white mb-4">Top Customers</h3>
                {topCustomers.length > 0 ? (
                    <div className="space-y-3">
                        {topCustomers.map((customer, index) => (
                            <div
                                key={customer.customer_telegram_id}
                                className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold text-sm">
                                        {index + 1}
                                    </div>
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

            <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
                <h3 className="text-xl font-bold text-white mb-4">Quick Actions</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <button
                        type="button"
                        onClick={() => void copyProductId()}
                        className="flex items-center gap-3 p-4 bg-slate-800/50 hover:bg-slate-700/50 rounded-xl transition-colors"
                    >
                        <Copy className="w-5 h-5 text-blue-400" />
                        <div className="text-left">
                            <div className="text-white font-medium">Copy Product ID</div>
                            <div className="text-white/60 text-sm">Salin ID produk</div>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => window.open(`/api/products/${product.id}/export`, '_blank')}
                        className="flex items-center gap-3 p-4 bg-slate-800/50 hover:bg-slate-700/50 rounded-xl transition-colors"
                    >
                        <Download className="w-5 h-5 text-green-400" />
                        <div className="text-left">
                            <div className="text-white font-medium">Export Data</div>
                            <div className="text-white/60 text-sm">Download laporan</div>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => router.push(`/dashboard/products/${product.id}/analytics`)}
                        className="flex items-center gap-3 p-4 bg-slate-800/50 hover:bg-slate-700/50 rounded-xl transition-colors"
                    >
                        <ExternalLink className="w-5 h-5 text-purple-400" />
                        <div className="text-left">
                            <div className="text-white font-medium">View Analytics</div>
                            <div className="text-white/60 text-sm">Lihat detail analytics</div>
                        </div>
                    </button>
                </div>
            </div>
        </div>
    )
}