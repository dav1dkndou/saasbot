'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import Image from 'next/image'
import {
    ArrowUpDown,
    Bot,
    Clock,
    Crown,
    Flame,
    Package,
    Rocket,
    Search,
    ShoppingBag,
    Sparkles,
    Store,
    Tag,
    TrendingUp,
    Users
} from 'lucide-react'
import { useInfiniteProducts, useInfiniteStores } from '../hooks'
import { Footer, Navbar } from '@/features/landing-page'

type StoreData = {
    id: string
    name: string
    description: string
    logo_url: string
    created_at: string
    bot: {
        id: string
        name: string
        username: string
        slug: string
    }
    owner: {
        id: string
        name: string
    }
    stats: {
        productCount: number
        recentOrders: number
    }
}

type CategoryData = {
    name: string
    count: number
}

type ProductData = {
    id: string
    name: string
    image_url: string
    category: string
    sold_count: number
    product_type: string
    store: {
        slug: string
        logo_url: string
        name: string
    }
}

type TabType = 'stores' | 'products'

type SortOption = {
    value: string
    label: string
}

type StoreBadge = {
    icon: typeof Crown
    label: string
    bgColor: string
    textColor: string
}

const MAX_VISIBLE_LENGTH = 5
const STORE_INITIAL_VISIBLE = 3
const NEW_STORE_DAYS = 7
const SKELETON_COUNT = 8
const STORE_LIMIT = 999999
const PRODUCT_LIMIT = 999999

const SORT_OPTIONS: SortOption[] = [
    { value: 'sold', label: 'Terlaris' },
    { value: 'newest', label: 'Terbaru' },
    { value: 'price_low', label: 'Termurah' },
    { value: 'price_high', label: 'Termahal' }
]

function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleDateString('id-ID', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    })
}

function censorName(name: string): string {
    if (!name || name.length <= STORE_INITIAL_VISIBLE) {
        return '***'
    }

    return name.substring(0, STORE_INITIAL_VISIBLE) + '*'.repeat(Math.min(name.length - STORE_INITIAL_VISIBLE, MAX_VISIBLE_LENGTH))
}

function isNewStore(createdAt: string): boolean {
    const created = new Date(createdAt)
    const now = new Date()
    const diffDays = (now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24)
    return diffDays < NEW_STORE_DAYS
}

function getStoreBadge(store: StoreData): StoreBadge | null {
    if (store.stats.recentOrders >= 10) {
        return {
            icon: Crown,
            label: 'Top Seller',
            bgColor: 'bg-amber-500',
            textColor: 'text-white'
        }
    }

    if (isNewStore(store.created_at)) {
        return {
            icon: Sparkles,
            label: 'Baru',
            bgColor: 'bg-blue-500',
            textColor: 'text-white'
        }
    }

    if (store.stats.productCount >= 5) {
        return {
            icon: Flame,
            label: 'Populer',
            bgColor: 'bg-orange-500',
            textColor: 'text-white'
        }
    }

    return null
}

function normalizeError(error: unknown): string {
    return error instanceof Error ? error.message : 'Terjadi kesalahan saat memuat data.'
}

export default function StoreDirectoryPage() {
    const [searchTerm, setSearchTerm] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [activeTab, setActiveTab] = useState<TabType>('stores')
    const [selectedCategory, setSelectedCategory] = useState('')
    const [sortBy, setSortBy] = useState('sold')

    const observerRef = useRef<IntersectionObserver | null>(null)
    const loadMoreRef = useRef<HTMLDivElement | null>(null)

    const {
        data: storesData,
        fetchNextPage: fetchNextStores,
        isFetchingNextPage: isFetchingNextStores,
        isLoading: isLoadingStores,
        isError: isErrorStores,
        error: errorStores
    } = useInfiniteStores({ search: searchQuery, limit: STORE_LIMIT })

    const {
        data: productsData,
        fetchNextPage: fetchNextProducts,
        isFetchingNextPage: isFetchingNextProducts,
        isLoading: isLoadingProducts,
        isError: isErrorProducts,
        error: errorProducts
    } = useInfiniteProducts({
        category: selectedCategory,
        sort: sortBy,
        search: searchQuery,
        limit: PRODUCT_LIMIT
    })

    const stores = (storesData?.pages.flatMap((page) => page.data) ?? []) as StoreData[]
    const products = (productsData?.pages.flatMap((page: { data: ProductData[] }) => page.data) ?? []) as ProductData[]
    const categories = (productsData?.pages[0]?.categories ?? []) as CategoryData[]
    const storesPagination = storesData?.pages[storesData.pages.length - 1]?.pagination
    const productsPagination = productsData?.pages[productsData.pages.length - 1]?.pagination

    const loading = activeTab === 'stores' ? isLoadingStores : isLoadingProducts
    const loadingMore = activeTab === 'stores' ? isFetchingNextStores : isFetchingNextProducts
    const error = activeTab === 'stores'
        ? isErrorStores
            ? normalizeError(errorStores)
            : null
        : isErrorProducts
            ? normalizeError(errorProducts)
            : null
    const pagination = activeTab === 'stores' ? storesPagination : productsPagination

    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                const [entry] = entries
                if (!entry.isIntersecting || loading || loadingMore || !pagination?.hasNext) {
                    return
                }

                if (activeTab === 'stores') {
                    fetchNextStores()
                    return
                }

                fetchNextProducts()
            },
            {
                root: null,
                rootMargin: '100px',
                threshold: 0.1
            }
        )

        observerRef.current = observer

        if (loadMoreRef.current) {
            observer.observe(loadMoreRef.current)
        }

        return () => observer.disconnect()
    }, [activeTab, fetchNextProducts, fetchNextStores, loading, loadingMore, pagination])

    const handleTabChange = (tab: TabType) => {
        setActiveTab(tab)
        setSearchTerm('')
        setSearchQuery('')
    }

    const handleSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        setSearchQuery(searchTerm.trim())
    }

    return (
        <div className="min-h-screen bg-slate-900">
            <Navbar />

            <section className="pt-24 pb-8 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto">
                    <motion.div
                        initial={{ opacity: 0, y: 30 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6 }}
                        className="relative w-full rounded-3xl overflow-hidden mb-10 shadow-2xl bg-slate-900"
                    >
                        <div className="absolute inset-0">
                            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-900/40 via-slate-900 to-slate-900"></div>
                            <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-blue-600/20 rounded-full blur-[100px] -translate-y-1/2 translate-x-1/3"></div>
                            <div className="absolute bottom-0 left-0 w-[400px] h-[400px] rounded-full blur-[80px] translate-y-1/3 -translate-x-1/4"></div>
                            <div
                                className="absolute inset-0 opacity-20"
                                style={{
                                    backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)',
                                    backgroundSize: '20px 20px'
                                }}
                            ></div>
                        </div>

                        <div className="relative z-10 p-8 md:p-12 lg:p-16 flex flex-col md:flex-row items-center justify-between gap-8">
                            <div className="flex-1 max-w-2xl text-center md:text-left">
                                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wide mb-6">
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                                    New Arrivals Available
                                </div>

                                <h1 className="text-4xl md:text-5xl lg:text-6xl font-extrabold text-white tracking-tight mb-4 leading-tight">
                                    Digital Goods <br />
                                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-500 to-blue-500">Made Simple.</span>
                                </h1>

                                <p className="text-lg text-slate-300 mb-8 max-w-lg mx-auto md:mx-0 leading-relaxed">
                                    Discover premium software, streaming accounts, and game vouchers at unbeatable prices. Instant delivery guaranteed.
                                </p>

                                <div className="flex flex-col sm:flex-row items-center gap-4 justify-center md:justify-start">
                                    <button
                                        onClick={() => handleTabChange('products')}
                                        className="w-full sm:w-auto px-8 py-3.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold shadow-lg shadow-blue-600/25 transition-all flex items-center justify-center gap-2 transform hover:-translate-y-0.5"
                                    >
                                        <ShoppingBag className="w-5 h-5" />
                                        Shop Now
                                    </button>
                                    <button
                                        onClick={() => handleTabChange('stores')}
                                        className="w-full sm:w-auto px-8 py-3.5 bg-slate-800/80 hover:bg-slate-700 border border-slate-600 text-white rounded-xl font-semibold backdrop-blur-sm transition-all flex items-center justify-center gap-2"
                                    >
                                        <Store className="w-5 h-5" />
                                        View Stores
                                    </button>
                                </div>
                            </div>

                            <div className="hidden md:block relative">
                                <div className="w-64 h-64 bg-gradient-to-tr from-blue-500 to-purple-500 rounded-2xl rotate-6 opacity-20 blur-xl absolute inset-0"></div>
                                <div className="w-64 h-64 bg-slate-800 border border-slate-700 rounded-2xl relative shadow-2xl flex items-center justify-center overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black/50 z-10"></div>
                                    <Rocket className="w-24 h-24 text-blue-500 opacity-80" />
                                    <div className="absolute bottom-4 left-4 z-20">
                                        <div className="text-xs text-slate-400 uppercase font-bold">Best Seller</div>
                                        <div className="text-white font-bold text-lg">Premium Bundle</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </motion.div>

                    <div className="flex justify-center mb-8">
                        <div className="inline-flex bg-slate-800 rounded-xl p-1.5 border border-slate-700">
                            <button
                                onClick={() => handleTabChange('stores')}
                                className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-medium transition-all duration-200 ${activeTab === 'stores' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'
                                    }`}
                            >
                                <Store className="w-4 h-4" />
                                Toko
                            </button>
                            <button
                                onClick={() => handleTabChange('products')}
                                className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-medium transition-all duration-200 ${activeTab === 'products' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'
                                    }`}
                            >
                                <Package className="w-4 h-4" />
                                Produk
                            </button>
                        </div>
                    </div>

                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.2 }}
                        className="max-w-xl mx-auto mb-8"
                    >
                        <form onSubmit={handleSearch}>
                            <div className="relative">
                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 w-5 h-5" />
                                <input
                                    type="text"
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                    placeholder={activeTab === 'stores' ? 'Cari toko...' : 'Cari produk...'}
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-12 pr-24 py-3.5 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                                />
                                <button
                                    type="submit"
                                    className="absolute right-2 top-1/2 -translate-y-1/2 bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 rounded-lg font-medium transition-colors"
                                >
                                    Cari
                                </button>
                            </div>
                        </form>
                    </motion.div>

                    {activeTab === 'products' && categories.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.4, delay: 0.3 }}
                            className="mb-8"
                        >
                            <div className="flex items-center gap-3 mb-4">
                                <Tag className="w-5 h-5 text-slate-400" />
                                <span className="text-sm font-medium text-slate-400">Kategori</span>
                            </div>
                            <div className="flex flex-wrap gap-2 overflow-x-auto pb-2">
                                <button
                                    onClick={() => setSelectedCategory('')}
                                    className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${selectedCategory === ''
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
                                        }`}
                                >
                                    Semua
                                </button>
                                {categories.map((category) => (
                                    <button
                                        key={category.name}
                                        onClick={() => setSelectedCategory(category.name)}
                                        className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${selectedCategory === category.name
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
                                            }`}
                                    >
                                        {category.name}
                                        <span className="ml-1.5 text-xs opacity-70">({category.count})</span>
                                    </button>
                                ))}
                            </div>

                            <div className="flex items-center gap-3 mt-4">
                                <ArrowUpDown className="w-4 h-4 text-slate-400" />
                                <span className="text-sm text-slate-400">Urutkan:</span>
                                <div className="flex gap-2">
                                    {SORT_OPTIONS.map((option) => (
                                        <button
                                            key={option.value}
                                            onClick={() => setSortBy(option.value)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${sortBy === option.value ? 'bg-slate-700 text-white' : 'text-slate-500 hover:text-white'
                                                }`}
                                        >
                                            {option.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </motion.div>
                    )}
                </div>
            </section>

            <section className="pb-20 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto">
                    {loading ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                                <div key={`skeleton-${index}`} className="bg-slate-800 border border-slate-700 rounded-2xl p-5 animate-pulse">
                                    <div className="flex items-start gap-3 mb-4">
                                        <div className="w-14 h-14 bg-slate-700 rounded-xl" />
                                        <div className="flex-1">
                                            <div className="h-5 bg-slate-700 rounded mb-2 w-3/4" />
                                            <div className="h-4 bg-slate-700 rounded w-1/2" />
                                        </div>
                                    </div>
                                    <div className="space-y-2 mb-4">
                                        <div className="h-4 bg-slate-700 rounded" />
                                        <div className="h-4 bg-slate-700 rounded w-2/3" />
                                    </div>
                                    <div className="h-10 bg-slate-700 rounded-xl" />
                                </div>
                            ))}
                        </div>
                    ) : error ? (
                        <div className="text-center py-16">
                            <div className="bg-slate-800 border border-red-500/30 rounded-2xl p-8 max-w-md mx-auto">
                                <Store className="w-12 h-12 text-red-400 mx-auto mb-4" />
                                <h3 className="text-xl font-semibold text-white mb-2">Gagal Memuat</h3>
                                <p className="text-slate-400 mb-4">{error}</p>
                                <button
                                    onClick={() => window.location.reload()}
                                    className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-xl font-medium transition-colors"
                                >
                                    Coba Lagi
                                </button>
                            </div>
                        </div>
                    ) : activeTab === 'stores' ? (
                        stores.length === 0 ? (
                            <div className="text-center py-16">
                                <Store className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                                <h3 className="text-xl font-semibold text-white mb-2">Belum Ada Toko</h3>
                                <p className="text-slate-400">
                                    {searchQuery ? 'Tidak ada toko yang sesuai.' : 'Belum ada toko terdaftar.'}
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-12">
                                    {stores.map((store, index) => {
                                        const badge = getStoreBadge(store)
                                        const BadgeIcon = badge?.icon

                                        return (
                                            <motion.div
                                                key={store.id}
                                                initial={{ opacity: 0, y: 20 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ duration: 0.4, delay: index * 0.05 }}
                                                className="group"
                                            >
                                                <div className="relative bg-slate-800 border border-slate-700 rounded-2xl p-5 hover:border-blue-500/50 transition-all duration-300 hover:shadow-lg hover:shadow-blue-500/10">
                                                    {badge && BadgeIcon && (
                                                        <div className={`absolute -top-2 -right-2 ${badge.bgColor} ${badge.textColor} px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 shadow-lg`}>
                                                            <BadgeIcon className="w-3 h-3" />
                                                            {badge.label}
                                                        </div>
                                                    )}

                                                    <div className="flex items-start gap-3 mb-4">
                                                        <div className="relative">
                                                            {store.logo_url ? (
                                                                <Image
                                                                    src={store.logo_url}
                                                                    alt={store.name}
                                                                    width={56}
                                                                    height={56}
                                                                    className="w-14 h-14 rounded-xl object-cover border border-slate-600"
                                                                    onError={(event) => {
                                                                        event.currentTarget.style.display = 'none'
                                                                    }}
                                                                />
                                                            ) : (
                                                                <div className="w-14 h-14 bg-blue-600 rounded-xl flex items-center justify-center">
                                                                    <Store className="w-7 h-7 text-white" />
                                                                </div>
                                                            )}
                                                            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-green-500 rounded-full border-2 border-slate-800" />
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <h3 className="text-lg font-bold text-white truncate group-hover:text-blue-400 transition-colors">
                                                                {store.name}
                                                            </h3>
                                                            <div className="flex items-center gap-1.5 text-sm text-slate-400">
                                                                <Bot className="w-3.5 h-3.5" />
                                                                <span className="truncate">@{store.bot.username}</span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <p className="text-slate-400 text-sm mb-4 line-clamp-2">
                                                        {store.description || 'Toko digital dengan berbagai produk menarik.'}
                                                    </p>

                                                    <div className="grid grid-cols-2 gap-3 mb-4">
                                                        <div className="bg-slate-900/50 border border-slate-700/50 rounded-xl p-3">
                                                            <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
                                                                <Package className="w-3.5 h-3.5" />
                                                                Produk
                                                            </div>
                                                            <p className="text-lg font-bold text-white">{store.stats.productCount}</p>
                                                        </div>
                                                        <div className="bg-slate-900/50 border border-slate-700/50 rounded-xl p-3">
                                                            <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
                                                                <TrendingUp className="w-3.5 h-3.5" />
                                                                Terjual
                                                            </div>
                                                            <p className="text-lg font-bold text-white">{store.stats.recentOrders}</p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between text-xs text-slate-500 mb-4 pb-3 border-b border-slate-700/50">
                                                        <div className="flex items-center gap-1.5">
                                                            <Users className="w-3.5 h-3.5" />
                                                            <span>{censorName(store.owner.name)}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <Clock className="w-3 h-3" />
                                                            <span>{formatDate(store.created_at)}</span>
                                                        </div>
                                                    </div>

                                                    <div className="flex gap-2">
                                                        <Link href={`/store/${store.bot.slug}`} className="flex-1">
                                                            <button className="w-full bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl font-medium text-sm transition-colors flex items-center justify-center gap-2">
                                                                <ShoppingBag className="w-4 h-4" />
                                                                Lihat Toko
                                                            </button>
                                                        </Link>
                                                        <a
                                                            href={`https://t.me/${store.bot.username}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="bg-slate-700 hover:bg-slate-600 text-white p-2.5 rounded-xl transition-colors"
                                                        >
                                                            <Bot className="w-5 h-5" />
                                                        </a>
                                                    </div>
                                                </div>
                                            </motion.div>
                                        )
                                    })}
                                </div>

                                <div ref={loadMoreRef} className="flex justify-center py-8">
                                    {loadingMore && (
                                        <div className="flex items-center gap-3 text-slate-400">
                                            <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                            <span>Memuat lebih banyak...</span>
                                        </div>
                                    )}
                                    {!loadingMore && pagination && pagination.hasNext && (
                                        <div className="text-sm text-slate-500">Menampilkan {stores.length} dari {pagination.total} toko</div>
                                    )}
                                    {!loadingMore && pagination && !pagination.hasNext && stores.length > 0 && (
                                        <div className="text-sm text-slate-400">Semua toko ditampilkan ({stores.length} toko)</div>
                                    )}
                                </div>
                            </>
                        )
                    ) : products.length === 0 ? (
                        <div className="text-center py-16">
                            <Package className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                            <h3 className="text-xl font-semibold text-white mb-2">Belum Ada Produk</h3>
                            <p className="text-slate-400">
                                {searchQuery || selectedCategory ? 'Tidak ada produk yang sesuai.' : 'Belum ada produk terdaftar.'}
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 mb-12">
                                {products.map((product, index) => (
                                    <motion.div
                                        key={product.id}
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.4, delay: index * 0.03 }}
                                    >
                                        <Link href={`/store/${product.store.slug}/product/${product.id}`}>
                                            <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden hover:border-blue-500/50 transition-all duration-300 hover:shadow-lg hover:shadow-blue-500/10 group cursor-pointer">
                                                <div className="relative aspect-square bg-slate-900">
                                                    {product.image_url ? (
                                                        <Image
                                                            src={product.image_url}
                                                            alt={product.name}
                                                            fill
                                                            className="object-cover group-hover:scale-105 transition-transform duration-300"
                                                        />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center">
                                                            <Package className="w-12 h-12 text-slate-700" />
                                                        </div>
                                                    )}
                                                    {product.category && (
                                                        <div className="absolute top-2 left-2 bg-slate-900/80 backdrop-blur-sm text-white text-xs px-2 py-1 rounded-md">
                                                            {product.category}
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="p-3">
                                                    <h4 className="text-sm font-medium text-white truncate group-hover:text-blue-400 transition-colors">
                                                        {product.name}
                                                    </h4>

                                                    <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
                                                        <div className="flex items-center gap-1">
                                                            <ShoppingBag className="w-3 h-3" />
                                                            <span>{product.sold_count} Terjual</span>
                                                        </div>
                                                        {product.product_type && (
                                                            <div className="flex items-center gap-1">
                                                                <Tag className="w-3 h-3" />
                                                                <span>{product.product_type}</span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="mt-3 pt-2 border-t border-slate-700/50 flex items-center gap-2">
                                                        {product.store.logo_url ? (
                                                            <Image
                                                                src={product.store.logo_url}
                                                                alt={product.store.name}
                                                                width={20}
                                                                height={20}
                                                                className="w-5 h-5 rounded-md object-cover"
                                                            />
                                                        ) : (
                                                            <div className="w-5 h-5 bg-blue-600 rounded-md flex items-center justify-center">
                                                                <Store className="w-3 h-3 text-white" />
                                                            </div>
                                                        )}
                                                        <span className="text-xs text-slate-400 truncate flex-1">{product.store.name}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </Link>
                                    </motion.div>
                                ))}
                            </div>

                            <div ref={loadMoreRef} className="flex justify-center py-8">
                                {loadingMore && (
                                    <div className="flex items-center gap-3 text-slate-400">
                                        <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                        <span>Memuat lebih banyak...</span>
                                    </div>
                                )}
                                {!loadingMore && pagination && pagination.hasNext && (
                                    <div className="text-sm text-slate-500">Menampilkan {products.length} dari {pagination.total} produk</div>
                                )}
                                {!loadingMore && pagination && !pagination.hasNext && products.length > 0 && (
                                    <div className="text-sm text-slate-400">Semua produk ditampilkan ({products.length} produk)</div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </section>

            <section className="py-16 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
                <div className="max-w-6xl mx-auto relative">
                    <div className="bg-gradient-to-br from-slate-800/80 to-slate-900/80 rounded-3xl p-8 md:p-12 border border-slate-700/50 backdrop-blur-sm">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
                            <div>
                                <h2 className="text-2xl md:text-3xl lg:text-4xl font-extrabold text-white leading-tight mb-4">
                                    Mulai Jualan Digital & <br />
                                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-blue-500">
                                        Raih Penghasilan Tanpa Batas!
                                    </span>
                                </h2>
                                <p className="text-slate-400 text-sm md:text-base mb-6 leading-relaxed">
                                    Mulai dari Rp 15.000/bulan dengan sistem pembayaran otomatis 24/7. Bergabung dengan 500+ seller digital di Indonesia!
                                </p>

                                <div className="flex flex-wrap gap-4 mb-8">
                                    <div className="flex items-center gap-2 text-slate-300 text-sm">
                                        <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center">
                                            <svg className="w-3 h-3 text-green-400" fill="currentColor" viewBox="0 0 20 20">
                                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                            </svg>
                                        </div>
                                        Gratis Trial 7 Hari
                                    </div>
                                    <div className="flex items-center gap-2 text-slate-300 text-sm">
                                        <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center">
                                            <svg className="w-3 h-3 text-green-400" fill="currentColor" viewBox="0 0 20 20">
                                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                            </svg>
                                        </div>
                                        Bot Telegram Otomatis
                                    </div>
                                    <div className="flex items-center gap-2 text-slate-300 text-sm">
                                        <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center">
                                            <svg className="w-3 h-3 text-green-400" fill="currentColor" viewBox="0 0 20 20">
                                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                            </svg>
                                        </div>
                                        Rp 15K/bulan
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-3">
                                    <Link href="/register">
                                        <button className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm transition-all shadow-lg shadow-blue-600/25 hover:shadow-blue-500/40 flex items-center gap-2">
                                            <Rocket className="w-4 h-4" />
                                            Daftar Sekarang
                                        </button>
                                    </Link>
                                    <Link href="/#pricing">
                                        <button className="px-6 py-3 bg-slate-700/50 hover:bg-slate-600/50 text-white rounded-xl font-semibold text-sm transition-all border border-slate-600/50 hover:border-slate-500/50">
                                            Lihat Harga
                                        </button>
                                    </Link>
                                </div>
                            </div>

                            <div className="hidden lg:flex justify-center">
                                <div className="relative">
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="bg-gradient-to-br from-blue-600/90 to-blue-700/10 rounded-2xl p-5 border border-blue-500/20">
                                            <div className="text-3xl font-bold text-white mb-1">500+</div>
                                            <div className="text-sm text-slate-400">Toko Aktif</div>
                                        </div>
                                        <div className="bg-gradient-to-br from-green-600/20 to-green-700/10 rounded-2xl p-5 border border-green-500/20">
                                            <div className="text-3xl font-bold text-white mb-1">50K+</div>
                                            <div className="text-sm text-slate-400">Transaksi/Bulan</div>
                                        </div>
                                        <div className="bg-gradient-to-br from-purple-600/20 to-purple-700/10 rounded-2xl p-5 border border-purple-500/20">
                                            <div className="text-3xl font-bold text-white mb-1">24/7</div>
                                            <div className="text-sm text-slate-400">Auto Delivery</div>
                                        </div>
                                        <div className="bg-gradient-to-br from-orange-600/20 to-orange-700/10 rounded-2xl p-5 border border-orange-500/20">
                                            <div className="text-3xl font-bold text-white mb-1">Rp 15K</div>
                                            <div className="text-sm text-slate-400">/Bulan</div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <Footer />
        </div>
    )
}
