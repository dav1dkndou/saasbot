'use client'

import { logger } from '@/lib/logger';
import { use, useEffect, useState, useRef, useCallback } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import AddToCartButton from '@/components/storefront/AddToCartButton'

import { getStorefrontData } from '@/features/store/api/storefrontApi'

interface ProductVariant {
    id: string
    name: string
    description: string
    price: number
    stock: number
}

interface Product {
    id: string
    name: string
    description: string
    price: number
    stock: number
    category: string
    image_url: string
    product_type: string
    has_variants: boolean
    variants: ProductVariant[]
    terms_conditions?: string
}

interface StorefrontData {
    bot: {
        id: string
        name: string
        username: string
        description: string
        slug: string
        telegram_link: string
    }
    store: {
        id: string
        name: string
        description: string
        logo_url: string
        banner_url?: string
    }
    products: Product[]
    total_products: number
}

const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

export default function ProductDetailPage({
    params
}: {
    params: Promise<{ slug: string; productId: string }>
}) {
    const resolvedParams = use(params)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [data, setData] = useState<StorefrontData | null>(null)
    const [product, setProduct] = useState<Product | null>(null)
    const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null)
    const [quantity, setQuantity] = useState(1)
    const [activeTab, setActiveTab] = useState<'description' | 'terms'>('description')
    const [variantSearch, setVariantSearch] = useState('')
    const [showAllVariants, setShowAllVariants] = useState(false)
    const [showFullVariantDesc, setShowFullVariantDesc] = useState(false)
    const [showMobileOrder, setShowMobileOrder] = useState(false)
    const fetchedRef = useRef(false)
    const stockCheckIntervalRef = useRef<NodeJS.Timeout | null>(null)

    const fetchStorefrontData = useCallback(async (skipCache = false) => {
        try {
            setLoading(true)
            setError(null)

            const cacheKey = `product_${resolvedParams.slug}_${resolvedParams.productId}`
            if (!skipCache) {
                const cached = sessionStorage.getItem(cacheKey)
                if (cached) {
                    const { data: cachedData, timestamp } = JSON.parse(cached)
                    if (Date.now() - timestamp < CACHE_TTL) {
                        setData(cachedData)
                        const foundProduct = cachedData.products.find((p: Product) => p.id === resolvedParams.productId)
                        if (foundProduct) {
                            setProduct(foundProduct)
                            setLoading(false)
                            return
                        }
                    }
                }
            }

            const result = await getStorefrontData(resolvedParams.slug)

            // apiInstance handles error status by throwing exceptions, so catch block handles it.
            // But we should check result.success if backend returns 200 with success:false
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            if (!result.success && (result as any).error) {
                // Assuming result has StorefrontData structure, but if it fails with custom error format from backend
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                throw new Error((result as any).error || 'Failed to load store')
            }

            sessionStorage.setItem(cacheKey, JSON.stringify({
                data: result,
                timestamp: Date.now()
            }))

            setData(result)

            const foundProduct = result.products.find((p: Product) => p.id === resolvedParams.productId)
            if (!foundProduct) {
                setError('Produk tidak ditemukan')
                return
            }

            setProduct(foundProduct)
        } catch (err) {
            console.error('Failed to fetch product:', err)
            setError((err instanceof Error ? err.message : String(err)) || 'Failed to load product data')
        } finally {
            setLoading(false)
        }
    }, [resolvedParams.slug, resolvedParams.productId])

    useEffect(() => {
        if (!fetchedRef.current) {
            fetchedRef.current = true
            fetchStorefrontData()
        }
    }, [fetchStorefrontData])

    useEffect(() => {
        if (stockCheckIntervalRef.current) {
            clearInterval(stockCheckIntervalRef.current)
        }

        if (product) {
            stockCheckIntervalRef.current = setInterval(async () => {
                try {
                    const cacheKey = `product_${resolvedParams.slug}_${resolvedParams.productId}`
                    sessionStorage.removeItem(cacheKey)

                    const result = await getStorefrontData(resolvedParams.slug)

                    // Assuming here success is true if it doesn't throw
                    const foundProduct = result.products.find((p: Product) => p.id === resolvedParams.productId)
                    if (foundProduct) {
                        setProduct(foundProduct)
                        setData(result)
                    }
                } catch (err) {
                    console.error('Failed to refresh product:', err)
                }
            }, 30000)
        }

        return () => {
            if (stockCheckIntervalRef.current) {
                clearInterval(stockCheckIntervalRef.current)
            }
        }
    }, [product, resolvedParams.slug, resolvedParams.productId])

    const formatPrice = (price: number) => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
        }).format(price)
    }

    const getCurrentPrice = () => {
        if (product?.has_variants && selectedVariant) {
            return selectedVariant.price
        }
        return product?.price || 0
    }

    const getCurrentStock = () => {
        if (product?.has_variants && selectedVariant) {
            return selectedVariant.stock
        }
        return product?.stock || 0
    }

    const filteredVariants = product?.variants.filter(v =>
        v.name.toLowerCase().includes(variantSearch.toLowerCase()) ||
        v.description?.toLowerCase().includes(variantSearch.toLowerCase())
    ) || []

    const VARIANT_LIMIT = 6
    const displayedVariants = showAllVariants ? filteredVariants : filteredVariants.slice(0, VARIANT_LIMIT)
    const hasMoreVariants = filteredVariants.length > VARIANT_LIMIT

    const handleShare = async () => {
        const shareData = {
            title: product?.name || 'Product',
            text: `Check out ${product?.name} - ${formatPrice(getCurrentPrice())}`,
            url: window.location.href
        }

        try {
            if (navigator.share) {
                await navigator.share(shareData)
            } else {
                await navigator.clipboard.writeText(window.location.href)
                alert('Link produk disalin ke clipboard!')
            }
        } catch (err) {
            logger.dev('Error sharing:', err)
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-100 dark:bg-[#0f172a] flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <p className="text-gray-600 dark:text-gray-300">Memuat produk...</p>
                </div>
            </div>
        )
    }

    if (error || !data || !product) {
        return (
            <StorefrontLayout
                slug={resolvedParams.slug}
                storeName="Store"
                storeUsername=""
            >
                <div className="flex items-center justify-center min-h-96 p-4">
                    <div className="max-w-md w-full bg-white dark:bg-[#1f2937] rounded-xl p-8 text-center border border-gray-200 dark:border-gray-700">
                        <span className="material-icons-outlined text-6xl text-red-500 mb-4">inventory_2</span>
                        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Produk Tidak Ditemukan</h2>
                        <p className="text-gray-600 dark:text-gray-400 mb-6">{error || 'Produk yang Anda cari tidak tersedia'}</p>
                        <Link
                            href={`/store/${resolvedParams.slug}/products`}
                            className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                        >
                            Kembali ke Produk
                        </Link>
                    </div>
                </div>
            </StorefrontLayout>
        )
    }

    const currentStock = getCurrentStock()
    const _stockStatus = currentStock === 0 ? 'Habis' : currentStock < 10 ? `Sisa ${currentStock}` : `Tersedia (${currentStock})`
    const _stockColor = currentStock === 0 ? 'red' : currentStock < 10 ? 'yellow' : 'green'

    return (
        <StorefrontLayout
            slug={resolvedParams.slug}
            storeName={data.store.name}
            storeUsername={data.bot.username}
            storeLogo={data.store.logo_url}
            telegramLink={data.bot.telegram_link}
        >
            <link href="https://fonts.googleapis.com/icon?family=Material+Icons+Outlined" rel="stylesheet" />

            <div className="flex-1 overflow-y-auto p-4 md:p-8 pb-96 lg:pb-8">
                {/* Breadcrumb */}
                <nav className="flex text-sm text-gray-500 dark:text-gray-400 mb-6">
                    <ol className="flex items-center space-x-2">
                        <li><Link href={`/store/${resolvedParams.slug}`} className="hover:text-blue-600 transition-colors">Home</Link></li>
                        <li><span className="text-gray-400">/</span></li>
                        <li><Link href={`/store/${resolvedParams.slug}/products`} className="hover:text-blue-600 transition-colors">Produk</Link></li>
                        <li><span className="text-gray-400">/</span></li>
                        <li className="text-gray-900 dark:text-white font-medium">{product.name}</li>
                    </ol>
                </nav>

                {/* Back Button */}
                <div className="mb-6">
                    <Link
                        href={`/store/${resolvedParams.slug}/products`}
                        className="inline-flex items-center text-gray-500 dark:text-gray-400 hover:text-blue-600 transition-colors text-sm"
                    >
                        <span className="material-icons-outlined text-base mr-1">arrow_back</span>
                        Kembali ke Produk
                    </Link>
                </div>

                {/* Product Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    {/* Product Image */}
                    <div className="lg:col-span-4">
                        <div className="aspect-square rounded-2xl overflow-hidden bg-black border border-gray-200 dark:border-gray-700 relative shadow-2xl">
                            {product.image_url ? (
                                <Image
                                    src={product.image_url}
                                    alt={product.name}
                                    fill
                                    sizes="(min-width: 1024px) 33vw, 100vw"
                                    className="object-cover"
                                />
                            ) : (
                                <div className="absolute inset-0 bg-gradient-to-br from-gray-900 to-gray-700 flex items-center justify-center">
                                    <span className="material-icons-outlined text-[10rem] text-gray-500">inventory_2</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Product Info */}
                    <div className="lg:col-span-8">
                        {/* Badges */}
                        <div className="flex flex-wrap gap-2 mb-4">
                            {product.category && (
                                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center">
                                    <span className="material-icons-outlined text-sm mr-1">local_offer</span> {product.category}
                                </span>
                            )}
                            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400">
                                {product.product_type === 'digital' ? 'Digital' : 'Fisik'}
                            </span>
                        </div>

                        {/* Product Name & Stock */}
                        <div className="mb-2 flex items-start justify-between gap-4">
                            <div className="flex-1">
                                <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{product.name}</h1>
                            </div>
                            <button
                                onClick={handleShare}
                                className="p-2 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                                title="Bagikan produk"
                            >
                                <span className="material-icons-outlined text-gray-600 dark:text-gray-200">share</span>
                            </button>
                        </div>

                        {/* Price */}
                        <div className="mb-8">
                            <span className="text-4xl font-bold text-blue-600">{formatPrice(getCurrentPrice())}</span>
                        </div>

                        {/* Tabs */}
                        <div className="mb-8">
                            <div className="border-b border-gray-200 dark:border-gray-700 flex space-x-6">
                                <button
                                    onClick={() => setActiveTab('description')}
                                    className={`pb-3 border-b-2 font-bold text-sm uppercase tracking-wide transition-colors ${activeTab === 'description'
                                        ? 'border-blue-600 text-blue-600'
                                        : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                                        }`}
                                >
                                    Deskripsi
                                </button>
                                {product.terms_conditions && (
                                    <button
                                        onClick={() => setActiveTab('terms')}
                                        className={`pb-3 border-b-2 font-medium text-sm uppercase tracking-wide transition-colors ${activeTab === 'terms'
                                            ? 'border-blue-600 text-blue-600'
                                            : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                                            }`}
                                    >
                                        S & K
                                    </button>
                                )}
                            </div>
                            <div className="py-6 text-gray-600 dark:text-gray-300 leading-relaxed bg-gray-50 dark:bg-[#1f2937] rounded-b-lg p-6 border border-t-0 border-gray-200 dark:border-gray-700">
                                {activeTab === 'description' ? (
                                    product.description ? (
                                        <div className="whitespace-pre-wrap">{product.description}</div>
                                    ) : (
                                        <p className="text-gray-500 dark:text-gray-400">Tidak ada deskripsi.</p>
                                    )
                                ) : (
                                    <div className="whitespace-pre-wrap">{product.terms_conditions}</div>
                                )}
                            </div>
                        </div>

                        {/* Variant Selector */}
                        {product.has_variants && product.variants.length > 0 && (
                            <div className="mb-8">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider">Pilih Variasi</h3>
                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                        {product.variants.length} pilihan
                                    </span>
                                </div>

                                {/* Search Bar - show if more than 6 variants */}
                                {product.variants.length > 6 && (
                                    <div className="relative mb-4">
                                        <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">search</span>
                                        <input
                                            type="text"
                                            placeholder="Cari variasi..."
                                            value={variantSearch}
                                            onChange={(e) => setVariantSearch(e.target.value)}
                                            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                                        />
                                    </div>
                                )}

                                {/* Variant Grid */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                                    {displayedVariants.length > 0 ? (
                                        displayedVariants.map((variant) => (
                                            <button
                                                key={variant.id}
                                                onClick={() => {
                                                    setSelectedVariant(variant)
                                                    setShowMobileOrder(true)
                                                }}
                                                disabled={variant.stock === 0}
                                                className={`text-left p-4 rounded-xl border-2 transition-all relative group ${selectedVariant?.id === variant.id
                                                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/10'
                                                    : variant.stock === 0
                                                        ? 'border-gray-200 dark:border-gray-700 bg-white dark:bg-[#1e293b] opacity-60 cursor-not-allowed'
                                                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-[#1e293b] hover:border-blue-600/50 dark:hover:border-blue-600/50'
                                                    }`}
                                            >
                                                <div className="font-bold text-gray-900 dark:text-white mb-1 line-clamp-1">{variant.name}</div>
                                                {variant.description && (
                                                    <div className="text-xs text-gray-500 dark:text-gray-400 mb-3 line-clamp-2">
                                                        {variant.description}
                                                    </div>
                                                )}
                                                <div className="flex justify-between items-end">
                                                    <span className="text-blue-600 font-bold">{formatPrice(variant.price)}</span>
                                                    <span className="text-xs text-gray-400">Stok: {variant.stock}</span>
                                                </div>
                                                {selectedVariant?.id === variant.id && (
                                                    <div className="absolute top-2 right-2 text-blue-600">
                                                        <span className="material-icons-outlined text-base">check_circle</span>
                                                    </div>
                                                )}
                                            </button>
                                        ))
                                    ) : (
                                        <div className="col-span-full text-center py-8">
                                            <span className="material-icons-outlined text-4xl text-gray-400 dark:text-gray-600 mb-2">search_off</span>
                                            <p className="text-gray-500 dark:text-gray-400 text-sm">Variasi tidak ditemukan</p>
                                        </div>
                                    )}
                                </div>

                                {/* Show More/Less Button */}
                                {!variantSearch && hasMoreVariants && (
                                    <div className="mt-4 text-center">
                                        <button
                                            onClick={() => setShowAllVariants(!showAllVariants)}
                                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                                        >
                                            {showAllVariants ? (
                                                <>
                                                    <span>Tampilkan Lebih Sedikit</span>
                                                    <span className="material-icons-outlined text-sm">expand_less</span>
                                                </>
                                            ) : (
                                                <>
                                                    <span>Lihat Semua ({product.variants.length - VARIANT_LIMIT} lainnya)</span>
                                                    <span className="material-icons-outlined text-sm">expand_more</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Order Section - Sticky on Mobile */}
                        <div className="lg:relative lg:bg-gray-50 lg:dark:bg-[#1f2937] lg:rounded-xl lg:p-6 lg:border lg:border-gray-200 lg:dark:border-gray-700">
                            {/* Desktop: normal card, Mobile: sticky footer */}
                            <div className="hidden lg:block">
                                {/* Selected Variant Detail - Show full description if long */}
                                {selectedVariant && selectedVariant.description && selectedVariant.description.length > 60 && (
                                    <div className="mb-6 p-4 rounded-lg">
                                        <div className="flex items-start gap-3">
                                            <span className="material-icons-outlined text-blue-600 text-lg mt-0.5">info</span>
                                            <div className="flex-1 min-w-0">
                                                <div className="font-semibold text-gray-900 dark:text-white text-sm mb-1 break-words">
                                                    Terpilih: {selectedVariant.name}
                                                </div>
                                                <div className={`text-xs text-gray-600 dark:text-gray-300 leading-relaxed break-words overflow-wrap-anywhere ${!showFullVariantDesc ? 'line-clamp-3' : ''}`}>
                                                    {selectedVariant.description}
                                                </div>
                                                {selectedVariant.description.length > 150 && (
                                                    <button
                                                        onClick={() => setShowFullVariantDesc(!showFullVariantDesc)}
                                                        className="mt-2 text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium flex items-center gap-1"
                                                    >
                                                        {showFullVariantDesc ? (
                                                            <>
                                                                <span>Lihat Lebih Sedikit</span>
                                                                <span className="material-icons-outlined" style={{ fontSize: '14px' }}>expand_less</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <span>Lihat Selengkapnya</span>
                                                                <span className="material-icons-outlined" style={{ fontSize: '14px' }}>expand_more</span>
                                                            </>
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Mobile Order Button - For products without variants or when no variant selected */}
                            {!showMobileOrder && (
                                <div className="lg:hidden mb-8">
                                    <button
                                        onClick={() => setShowMobileOrder(true)}
                                        className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold uppercase tracking-wide shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2"
                                    >
                                        <span className="material-icons-outlined">add_shopping_cart</span>
                                        Pesan Sekarang
                                    </button>
                                </div>
                            )}

                            {/* Mobile Sticky Footer - Show only when user explicitly shows it */}
                            {showMobileOrder && (
                                <div className="lg:hidden fixed bottom-16 left-0 right-0 bg-gray-50 dark:bg-[#1f2937] border-t border-gray-200 dark:border-gray-700 p-4 z-30">
                                    {/* Close Button - Only show if product has variants */}
                                    {product.has_variants && (
                                        <button
                                            onClick={() => setShowMobileOrder(false)}
                                            className="absolute top-2 right-2 p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                                            aria-label="Tutup"
                                        >
                                            <span className="material-icons-outlined text-gray-500 dark:text-gray-400" style={{ fontSize: '18px' }}>close</span>
                                        </button>
                                    )}

                                    {/* Selected Variant Detail - Collapsed on Mobile */}
                                    {selectedVariant && selectedVariant.description && selectedVariant.description.length > 60 && (
                                        <div className="mb-4 p-3 rounded-lg">
                                            <div className="flex items-start gap-2">
                                                <span className="material-icons-outlined text-blue-600 text-base mt-0.5">info</span>
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-semibold text-gray-900 dark:text-white text-xs mb-1 break-words">
                                                        Terpilih: {selectedVariant.name}
                                                    </div>
                                                    <div className={`text-[10px] text-gray-600 dark:text-gray-300 leading-relaxed break-words overflow-wrap-anywhere ${!showFullVariantDesc ? 'line-clamp-2' : ''}`}>
                                                        {selectedVariant.description}
                                                    </div>
                                                    {selectedVariant.description.length > 80 && (
                                                        <button
                                                            onClick={() => setShowFullVariantDesc(!showFullVariantDesc)}
                                                            className="mt-1 text-[10px] text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium flex items-center gap-1"
                                                        >
                                                            {showFullVariantDesc ? 'Lebih Sedikit' : 'Selengkapnya'}
                                                            <span className="material-icons-outlined" style={{ fontSize: '12px' }}>
                                                                {showFullVariantDesc ? 'expand_less' : 'expand_more'}
                                                            </span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase">Jumlah</div>
                                            <div className="flex items-center gap-2 mt-1">
                                                <button
                                                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                                                    disabled={quantity <= 1}
                                                    className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    <span className="material-icons-outlined text-sm">remove</span>
                                                </button>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max={getCurrentStock()}
                                                    value={quantity}
                                                    onChange={(e) => {
                                                        const val = parseInt(e.target.value) || 1
                                                        setQuantity(Math.min(getCurrentStock(), Math.max(1, val)))
                                                    }}
                                                    className="w-12 h-8 rounded-lg bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-center font-bold text-sm text-gray-900 dark:text-white focus:ring-blue-600 focus:border-blue-600"
                                                />
                                                <button
                                                    onClick={() => setQuantity(Math.min(getCurrentStock(), quantity + 1))}
                                                    disabled={quantity >= getCurrentStock()}
                                                    className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    <span className="material-icons-outlined text-sm">add</span>
                                                </button>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-[10px] text-gray-500 dark:text-gray-400">Total</div>
                                            <div className="text-xl font-bold text-blue-600">{formatPrice(getCurrentPrice() * quantity)}</div>
                                        </div>
                                    </div>
                                    {/* Primary: Add to Cart */}
                                    <AddToCartButton
                                        product={product}
                                        selectedVariant={selectedVariant}
                                        price={getCurrentPrice()}
                                        quantity={quantity}
                                        stock={getCurrentStock()}
                                        storeSlug={resolvedParams.slug}
                                        variant="mobile"
                                    />
                                    {/* Secondary: Telegram */}
                                    <a
                                        href={data.bot.telegram_link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="w-full mt-2 py-2.5 px-4 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg font-medium text-xs transition-all flex items-center justify-center gap-2"
                                    >
                                        <span className="material-icons-outlined text-sm">send</span>
                                        Pesan via Telegram
                                    </a>
                                </div>
                            )}

                            {/* Desktop Order Controls */}
                            <div className="hidden lg:block">
                                {/* Prompt to select variant if none selected */}
                                {product.has_variants && !selectedVariant ? (
                                    <div className="p-6 bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800 rounded-lg text-center">
                                        <span className="material-icons-outlined text-yellow-600 dark:text-yellow-500 text-3xl mb-2">touch_app</span>
                                        <p className="text-sm font-semibold text-gray-900 dark:text-white mb-1">Pilih Variasi Terlebih Dahulu</p>
                                        <p className="text-xs text-gray-600 dark:text-gray-400">Silakan pilih variasi produk yang Anda inginkan untuk melanjutkan pemesanan</p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4">
                                            <div className="w-full md:w-auto">
                                                <label className="block text-xs text-gray-500 dark:text-gray-400 mb-2 uppercase font-semibold">Jumlah</label>
                                                <div className="flex items-center space-x-2">
                                                    <button
                                                        onClick={() => setQuantity(Math.max(1, quantity - 1))}
                                                        disabled={quantity <= 1}
                                                        className="w-10 h-10 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    >
                                                        <span className="material-icons-outlined">remove</span>
                                                    </button>
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        max={getCurrentStock()}
                                                        value={quantity}
                                                        onChange={(e) => {
                                                            const val = parseInt(e.target.value) || 1
                                                            setQuantity(Math.min(getCurrentStock(), Math.max(1, val)))
                                                        }}
                                                        className="w-16 h-10 rounded-lg bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-center font-bold text-gray-900 dark:text-white focus:ring-blue-600 focus:border-blue-600"
                                                    />
                                                    <button
                                                        onClick={() => setQuantity(Math.min(getCurrentStock(), quantity + 1))}
                                                        disabled={quantity >= getCurrentStock()}
                                                        className="w-10 h-10 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    >
                                                        <span className="material-icons-outlined">add</span>
                                                    </button>
                                                </div>
                                            </div>
                                            <div className="text-right w-full md:w-auto">
                                                <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Total</div>
                                                <div className="text-2xl font-bold text-blue-600">{formatPrice(getCurrentPrice() * quantity)}</div>
                                            </div>
                                        </div>
                                        <div className="space-y-3">
                                            {/* Primary: Add to Cart */}
                                            <AddToCartButton
                                                product={product}
                                                selectedVariant={selectedVariant}
                                                price={getCurrentPrice()}
                                                quantity={quantity}
                                                stock={getCurrentStock()}
                                                storeSlug={resolvedParams.slug}
                                            />
                                            {/* Secondary: Telegram */}
                                            <a
                                                href={data.bot.telegram_link}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="w-full py-2.5 px-4 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg font-medium text-sm transition-all flex items-center justify-center gap-2"
                                            >
                                                <span className="material-icons-outlined text-base">send</span>
                                                Pesan via Telegram
                                            </a>
                                            <div className="flex items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                                <span className="material-icons-outlined text-sm">security</span>
                                                Pembayaran aman & otomatis terkirim
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Related Products */}
                {data.products.filter(p => p.id !== product.id && (p.category === product.category || !product.category)).slice(0, 5).length > 0 && (
                    <div className="mt-12 mb-12">
                        <div className="flex items-center justify-between mb-6">
                            <h2 className="flex items-center text-xl font-bold text-gray-900 dark:text-white">
                                <span className="material-icons-outlined mr-2 text-yellow-500">star</span>
                                Produk Serupa
                            </h2>
                            <Link
                                href={`/store/${resolvedParams.slug}/products${product.category ? `?category=${encodeURIComponent(product.category)}` : ''}`}
                                className="text-sm text-blue-600 hover:text-blue-400 flex items-center"
                            >
                                Lihat Semua <span className="material-icons-outlined text-sm ml-1">open_in_new</span>
                            </Link>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
                            {data.products
                                .filter(p => p.id !== product.id && (p.category === product.category || !product.category))
                                .slice(0, 5)
                                .map((relatedProduct) => (
                                    <Link
                                        key={relatedProduct.id}
                                        href={`/store/${resolvedParams.slug}/product/${relatedProduct.id}`}
                                        className="bg-white dark:bg-[#1f2937] rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden hover:border-blue-600 dark:hover:border-blue-600 transition-colors group cursor-pointer"
                                    >
                                        <div className="aspect-square bg-gray-100 dark:bg-gray-800 relative flex items-center justify-center overflow-hidden">
                                            {relatedProduct.image_url ? (
                                                <Image
                                                    src={relatedProduct.image_url}
                                                    alt={relatedProduct.name}
                                                    fill
                                                    sizes="200px"
                                                    className="object-cover group-hover:scale-110 transition-transform duration-300"
                                                />
                                            ) : (
                                                <span className="material-icons-outlined text-4xl text-gray-400 dark:text-gray-600">inventory_2</span>
                                            )}
                                        </div>
                                        <div className="p-4">
                                            <h4 className="font-bold text-gray-900 dark:text-white text-sm mb-1 truncate">{relatedProduct.name}</h4>
                                            <div className="text-blue-600 font-bold">{formatPrice(relatedProduct.price)}</div>
                                        </div>
                                    </Link>
                                ))}
                        </div>
                    </div>
                )}

                <footer className="text-center text-xs text-gray-400 dark:text-gray-600 mt-auto pt-8 pb-4">
                    © {new Date().getFullYear()} {data.store.name}. All rights reserved.
                </footer>
            </div>
        </StorefrontLayout>
    )
}
