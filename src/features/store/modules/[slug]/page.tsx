'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { AlertCircle, ExternalLink, Package, Store, Tag, TrendingUp } from 'lucide-react'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import { useStore } from '@/contexts/store'
import { getStorefrontData, type Product, type StorefrontData } from '@/features/store/api/storefrontApi'

type Params = { slug: string }

const FEATURED_LIMIT = 8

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

export default function StorefrontPage({ params }: { params: Promise<Params> }) {
    const resolvedParams = use(params)
    const { storeData } = useStore()

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [data, setData] = useState<StorefrontData | null>(null)
    const [showAllFeatured, setShowAllFeatured] = useState(false)

    const fetchStorefrontData = useCallback(async () => {
        try {
            setLoading(true)
            setError(null)

            const result = await getStorefrontData(resolvedParams.slug)
            if (!result.success) {
                const backendError = (result as { error?: unknown }).error
                throw new Error(typeof backendError === 'string' ? backendError : 'Failed to load store')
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

    const categories = useMemo(() => {
        if (!data) {
            return [] as string[]
        }

        return Array.from(new Set(data.products.map((product) => product.category).filter(Boolean)))
    }, [data])

    const featuredProducts = useMemo(() => {
        if (!data) {
            return [] as Product[]
        }

        if (showAllFeatured) {
            return data.products
        }

        return data.products.slice(0, FEATURED_LIMIT)
    }, [data, showAllFeatured])

    const hasMoreFeatured = (data?.products.length || 0) > FEATURED_LIMIT

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <p className="text-slate-300">Memuat toko...</p>
                </div>
            </div>
        )
    }

    if (error || !data) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8 text-center">
                    <AlertCircle className="w-16 h-16 text-red-400 mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-white mb-2">Toko Tidak Ditemukan</h2>
                    <p className="text-slate-400 mb-6">{error || 'Toko yang Anda cari tidak tersedia'}</p>
                    <Link href="/" className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors">
                        Kembali ke Beranda
                    </Link>
                </div>
            </div>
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
            <div className="relative h-48 md:h-64 overflow-hidden mt-8 lg:mt-0">
                {data.store.banner_url ? (
                    <>
                        <Image
                            width={640}
                            height={256}
                            src={data.store.banner_url}
                            alt={data.store.name}
                            className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/60 to-transparent"></div>
                    </>
                ) : (
                    <>
                        <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-700 to-slate-900"></div>
                        <div className="absolute inset-0 bg-gradient-to-tl from-blue-900/20 via-transparent to-cyan-900/20"></div>
                        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl"></div>
                        <div className="absolute bottom-0 left-0 w-72 h-72 bg-cyan-500/10 rounded-full blur-3xl"></div>
                        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImdyaWQiIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHBhdGggZD0iTSAwIDEwIEwgNDAgMTAgTSAxMCAwIEwgMTAgNDAgTSAwIDIwIEwgNDAgMjAgTSAyMCAwIEwgMjAgNDAgTSAwIDMwIEwgNDAgMzAgTSAzMCAwIEwgMzAgNDAiIGZpbGw9Im5vbmUiIHN0cm9rZT0id2hpdGUiIHN0cm9rZS1vcGFjaXR5PSIwLjAzIiBzdHJva2Utd2lkdGg9IjEiLz48L3BhdHRlcm4+PC9kZWZzPjxyZWN0IHdpZHRoPSIxMDAlIiBoZWlnaHQ9IjEwMCUiIGZpbGw9InVybCgjZ3JpZCkiLz48L3N2Zz4=')] opacity-40"></div>
                    </>
                )}

                <div className="relative h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center">
                    <div className="text-white max-w-2xl">
                        <div className="flex items-center space-x-4 mb-4">
                            {data.store.logo_url ? (
                                <Image
                                    width={64}
                                    height={64}
                                    src={data.store.logo_url}
                                    alt={data.store.name}
                                    className="w-16 h-16 rounded-xl object-cover border-2 border-white/20 shadow-lg"
                                />
                            ) : (
                                <div className="w-16 h-16 rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center shadow-lg">
                                    <Store className="w-8 h-8 text-white" />
                                </div>
                            )}
                            <div>
                                <h1 className="text-3xl md:text-4xl font-bold drop-shadow-lg">{data.store.name}</h1>
                                <p className="text-lg text-white/80 drop-shadow-md">@{data.bot.username}</p>
                            </div>
                        </div>
                        <p className="text-lg md:text-xl text-white/90 drop-shadow-md leading-relaxed">
                            {data.store.description || 'Temukan produk digital terbaik dengan harga terjangkau. Belanja mudah, cepat, dan aman!'}
                        </p>
                    </div>
                </div>
            </div>

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                {categories.length > 0 && (
                    <div className="mb-8">
                        <h2 className="text-xl font-bold text-white mb-4">Kategori</h2>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            {categories.map((category) => (
                                <Link
                                    key={category}
                                    href={`/store/${resolvedParams.slug}/products?category=${encodeURIComponent(category)}`}
                                    className="transition-all duration-300 group text-center"
                                >
                                    <div className="w-12 h-12 mx-auto mb-2 rounded-lg bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                                        <Tag className="w-6 h-6 text-white" />
                                    </div>
                                    <p className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors truncate">{category}</p>
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                <div className="mb-6 flex items-center justify-between">
                    <h2 className="text-2xl font-bold text-white flex items-center space-x-2">
                        <TrendingUp className="w-6 h-6 text-orange-400" />
                        <span>Produk Terlaris</span>
                    </h2>
                    <Link
                        href={`/store/${resolvedParams.slug}/products`}
                        className="text-blue-400 hover:text-blue-300 text-sm font-medium flex items-center space-x-1"
                    >
                        <span>Lihat Semua</span>
                        <ExternalLink className="w-4 h-4" />
                    </Link>
                </div>

                {data.products.length === 0 ? (
                    <div className="text-center py-16 bg-slate-800/30 backdrop-blur-sm border border-slate-700 rounded-lg">
                        <Package className="w-16 h-16 text-slate-600 mx-auto mb-4" />
                        <h3 className="text-xl font-semibold text-slate-400 mb-2">Belum Ada Produk</h3>
                        <p className="text-slate-500">Toko ini belum menambahkan produk</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 lg:gap-6">
                        {featuredProducts.map((product) => (
                            <Link
                                key={product.id}
                                href={`/store/${resolvedParams.slug}/product/${product.id}`}
                                className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl overflow-hidden hover:border-blue-500/50 hover:shadow-lg hover:shadow-blue-500/10 transition-all duration-300 group block"
                            >
                                <div className="relative aspect-square bg-slate-900/50">
                                    {product.image_url ? (
                                        <Image
                                            width={400}
                                            height={400}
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

                {hasMoreFeatured && !showAllFeatured && (
                    <div className="mt-8 text-center">
                        <button
                            onClick={() => setShowAllFeatured(true)}
                            className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium flex items-center space-x-2 mx-auto"
                        >
                            <Package className="w-5 h-5" />
                            <span>show more</span>
                        </button>
                    </div>
                )}

                {showAllFeatured && (
                    <div className="mt-8 text-center">
                        <button
                            onClick={() => setShowAllFeatured(false)}
                            className="px-8 py-3 bg-slate-600 hover:bg-slate-700 text-white rounded-lg transition-colors font-medium"
                        >
                            show less
                        </button>
                    </div>
                )}
            </main>
        </StorefrontLayout>
    )
}
