'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Package, Search, Tag, TrendingUp } from 'lucide-react'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import { useStore } from '@/contexts/store'
import { getStorefrontData, type Product, type StorefrontData } from '@/features/store/api/storefrontApi'

type Params = { slug: string }

const PRODUCTS_LIMIT = 8

function formatPrice(price: number): string {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(price)
}

function getMinVariantPrice(product: Product): number {
    if (!product.has_variants || product.variants.length === 0) {
        return product.price
    }

    return Math.min(...product.variants.map((variant) => variant.price))
}

function getErrorMessage(error: unknown): string {
    return (error instanceof Error ? error.message : String(error)) || 'Failed to load store data'
}

function stockBadge(stock: number) {
    if (stock === 0) {
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-500/20 text-red-400">Stok Habis</span>
    }

    if (stock < 10) {
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-yellow-500/20 text-yellow-400">Stok Terbatas</span>
    }

    return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-500/20 text-green-400">Tersedia</span>
}

export default function ProductsPage({ params }: { params: Promise<Params> }) {
    const resolvedParams = use(params)
    const searchParams = useSearchParams()
    const { storeData } = useStore()

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [data, setData] = useState<StorefrontData | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || '')
    const [showAllProducts, setShowAllProducts] = useState(false)

    const fetchStorefrontData = useCallback(async () => {
        try {
            setLoading(true)
            setError(null)

            const result = await getStorefrontData(resolvedParams.slug)
            if (!result.success) {
                const backendError = (result as { error?: unknown }).error
                throw new Error(typeof backendError === 'string' ? backendError : 'Gagal memuat produk')
            }

            setData(result)
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setLoading(false)
        }
    }, [resolvedParams.slug])

    useEffect(() => {
        fetchStorefrontData()
    }, [fetchStorefrontData])

    useEffect(() => {
        setSelectedCategory(searchParams.get('category') || '')
        setShowAllProducts(false)
    }, [searchParams])

    const categories = useMemo(
        () => Array.from(new Set((data?.products || []).map((product) => product.category).filter(Boolean))),
        [data?.products]
    )

    const allFilteredProducts = useMemo(() => {
        if (!data) {
            return [] as Product[]
        }

        const normalizedSearch = searchQuery.trim().toLowerCase()

        return data.products.filter((product) => {
            const matchesSearch =
                normalizedSearch.length === 0 ||
                product.name.toLowerCase().includes(normalizedSearch) ||
                product.description.toLowerCase().includes(normalizedSearch)

            const matchesCategory = selectedCategory === '' || product.category === selectedCategory

            return matchesSearch && matchesCategory
        })
    }, [data, searchQuery, selectedCategory])

    const filteredProducts = useMemo(() => {
        if (showAllProducts) {
            return allFilteredProducts
        }

        return allFilteredProducts.slice(0, PRODUCTS_LIMIT)
    }, [allFilteredProducts, showAllProducts])

    const hasMoreProducts = allFilteredProducts.length > PRODUCTS_LIMIT

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <p className="text-slate-300">Memuat produk...</p>
                </div>
            </div>
        )
    }

    if (error || !data) {
        return (
            <StorefrontLayout
                slug={resolvedParams.slug}
                storeName={storeData?.store.name || 'Store'}
                storeUsername={storeData?.bot.username || ''}
                storeLogo={storeData?.store.logo_url || undefined}
                telegramLink={storeData?.bot.telegram_link || undefined}
            >
                <div className="flex items-center justify-center min-h-96 p-4">
                    <div className="max-w-md w-full bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8 text-center">
                        <Package className="w-16 h-16 text-red-400 mx-auto mb-4" />
                        <h2 className="text-2xl font-bold text-white mb-2">Error</h2>
                        <p className="text-slate-400 mb-6">{error || 'Gagal memuat produk'}</p>
                    </div>
                </div>
            </StorefrontLayout>
        )
    }

    return (
        <StorefrontLayout
            slug={resolvedParams.slug}
            storeName={storeData?.store.name || 'Store'}
            storeUsername={storeData?.bot.username || ''}
            storeLogo={storeData?.store.logo_url || undefined}
            telegramLink={storeData?.bot.telegram_link || undefined}
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-white mb-2 flex items-center space-x-3">
                        <TrendingUp className="w-8 h-8 text-orange-400" />
                        <span>Semua Produk</span>
                    </h1>
                    <p className="text-slate-400">Produk diurutkan berdasarkan yang paling laris terjual</p>
                </div>

                <div className="mb-8 space-y-4">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                        <input
                            type="text"
                            placeholder="Cari produk..."
                            value={searchQuery}
                            onChange={(event) => {
                                setSearchQuery(event.target.value)
                                setShowAllProducts(false)
                            }}
                            className="w-full pl-10 pr-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                    </div>

                    {categories.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            <button
                                onClick={() => {
                                    setSelectedCategory('')
                                    setShowAllProducts(false)
                                }}
                                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${selectedCategory === ''
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-slate-800/50 text-slate-300 hover:bg-slate-700 border border-slate-700'
                                    }`}
                            >
                                Semua
                            </button>

                            {categories.map((category) => (
                                <button
                                    key={category}
                                    onClick={() => {
                                        setSelectedCategory(category)
                                        setShowAllProducts(false)
                                    }}
                                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center space-x-2 ${selectedCategory === category
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-800/50 text-slate-300 hover:bg-slate-700 border border-slate-700'
                                        }`}
                                >
                                    <Tag className="w-4 h-4" />
                                    <span>{category}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="mb-6 flex items-center justify-between">
                    <p className="text-slate-400">
                        Menampilkan {filteredProducts.length} dari {allFilteredProducts.length} produk
                        {selectedCategory && (
                            <span className="ml-2 px-2 py-1 bg-blue-600/20 text-blue-400 rounded text-sm">{selectedCategory}</span>
                        )}
                    </p>
                </div>

                {filteredProducts.length === 0 ? (
                    <div className="text-center py-16 bg-slate-800/30 backdrop-blur-sm border border-slate-700 rounded-lg">
                        <Package className="w-16 h-16 text-slate-600 mx-auto mb-4" />
                        <h3 className="text-xl font-semibold text-slate-400 mb-2">
                            {searchQuery || selectedCategory ? 'Produk Tidak Ditemukan' : 'Belum Ada Produk'}
                        </h3>
                        <p className="text-slate-500">
                            {searchQuery || selectedCategory
                                ? 'Coba ubah kata kunci pencarian atau kategori'
                                : 'Toko ini belum menambahkan produk'}
                        </p>
                        {(searchQuery || selectedCategory) && (
                            <button
                                onClick={() => {
                                    setSearchQuery('')
                                    setSelectedCategory('')
                                    setShowAllProducts(false)
                                }}
                                className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                            >
                                Reset Filter
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 lg:gap-6">
                        {filteredProducts.map((product) => (
                            <Link
                                key={product.id}
                                href={`/store/${resolvedParams.slug}/product/${product.id}`}
                                className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl overflow-hidden hover:border-blue-500/50 hover:shadow-lg hover:shadow-blue-500/10 transition-all duration-300 group block"
                            >
                                <div className="relative aspect-square bg-slate-900/50">
                                    {product.image_url ? (
                                        <Image
                                            fill
                                            src={product.image_url}
                                            alt={product.name}
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                        />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900">
                                            <Package className="w-12 h-12 text-slate-600" />
                                        </div>
                                    )}

                                    <div className="absolute inset-x-0 top-0 p-2 flex justify-between items-start">
                                        {product.category && (
                                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-500 text-white">
                                                {product.category}
                                            </span>
                                        )}
                                        <div className="flex flex-col items-end gap-1">
                                            {stockBadge(product.stock)}
                                            {product.sales_count > 0 && (
                                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-orange-500 text-white">
                                                    {product.sales_count} terjual
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="p-3">
                                    <h3 className="text-sm font-semibold text-white mb-2 line-clamp-2 min-h-[2.5rem] group-hover:text-blue-400 transition-colors leading-tight">
                                        {product.name}
                                    </h3>

                                    <div className="mb-2">
                                        {product.has_variants && product.variants.length > 0 ? (
                                            <div className="flex items-baseline gap-1.5">
                                                <span className="text-[10px] text-slate-500">dari</span>
                                                <span className="text-base font-bold text-blue-400">{formatPrice(getMinVariantPrice(product))}</span>
                                            </div>
                                        ) : (
                                            <span className="text-base font-bold text-blue-400">{formatPrice(product.price)}</span>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-2 border-t border-slate-700/50">
                                        <span className="flex items-center gap-1">
                                            <Package className="w-3 h-3" />
                                            {product.product_type === 'digital' ? 'Digital' : 'Fisik'}
                                        </span>
                                        <span>Stok: {product.stock}</span>
                                    </div>
                                </div>
                            </Link>
                        ))}
                    </div>
                )}

                {hasMoreProducts && !showAllProducts && !searchQuery && !selectedCategory && (
                    <div className="mt-8 text-center">
                        <button
                            onClick={() => setShowAllProducts(true)}
                            className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium flex items-center space-x-2 mx-auto"
                        >
                            <Package className="w-5 h-5" />
                            <span>show more</span>
                        </button>
                    </div>
                )}

                {showAllProducts && !searchQuery && !selectedCategory && (
                    <div className="mt-8 text-center">
                        <button
                            onClick={() => setShowAllProducts(false)}
                            className="px-8 py-3 bg-slate-600 hover:bg-slate-700 text-white rounded-lg transition-colors font-medium"
                        >
                            show less
                        </button>
                    </div>
                )}
            </div>
        </StorefrontLayout>
    )
}
