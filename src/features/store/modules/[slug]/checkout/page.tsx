'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    AlertCircle,
    ArrowLeft,
    Mail,
    Minus,
    Phone,
    Plus,
    ShoppingBag,
    Trash2,
    User
} from 'lucide-react'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import { useCart } from '@/contexts/cart'
import { checkout } from '@/features/store/api/storefrontApi'

interface StoreData {
    store: {
        id: string
        name: string
        logo_url: string | null
    }
    bot: {
        username: string
        telegram_link: string
    }
}

interface StorefrontResponse extends StoreData {
    success: boolean
    error?: string
}

const DEFAULT_STORE_NAME = 'Store'
const FETCH_STORE_ERROR = 'Gagal memuat data toko'
const CHECKOUT_ERROR_MESSAGE = 'Terjadi kesalahan saat checkout'
const CHECKOUT_FAILED_MESSAGE = 'Checkout failed'

const CURRENCY_FORMATTER = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
})

function formatPrice(price: number): string {
    return CURRENCY_FORMATTER.format(price)
}

export default function CheckoutPage({
    params
}: {
    params: Promise<{ slug: string }>
}) {
    const resolvedParams = use(params)
    const router = useRouter()
    const { items, removeItem, updateQuantity, getTotal, clearCart } = useCart()

    const [storeData, setStoreData] = useState<StoreData | null>(null)
    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [phone, setPhone] = useState('')

    const subtotal = getTotal()
    const isFormValid = Boolean(name.trim() && email.trim())

    const storeName = storeData?.store.name ?? DEFAULT_STORE_NAME
    const storeUsername = storeData?.bot.username ?? ''
    const storeLogo = storeData?.store.logo_url ?? undefined
    const telegramLink = storeData?.bot.telegram_link

    const summaryItems = useMemo(
        () =>
            items.map((item) => ({
                key: `${item.productId}-${item.variantId || 'no-variant'}`,
                label: `${item.productName}${item.variantName ? ` (${item.variantName})` : ''} x${item.quantity}`,
                subtotal: item.price * item.quantity
            })),
        [items]
    )

    const fetchStoreData = useCallback(async () => {
        try {
            const response = await fetch(`/api/storefront/${resolvedParams.slug}`)
            const result = (await response.json()) as StorefrontResponse

            if (!response.ok || !result.success) {
                throw new Error(result.error || FETCH_STORE_ERROR)
            }

            setStoreData(result)
            setError(null)
        } catch (fetchError) {
            setError(fetchError instanceof Error ? fetchError.message : FETCH_STORE_ERROR)
        } finally {
            setLoading(false)
        }
    }, [resolvedParams.slug])

    useEffect(() => {
        fetchStoreData()
    }, [fetchStoreData])

    const submitCheckout = useCallback(async () => {
        if (!isFormValid || items.length === 0) {
            return
        }

        setError(null)
        setSubmitting(true)

        try {
            const result = await checkout({
                storeSlug: resolvedParams.slug,
                customerName: name.trim(),
                customerEmail: email.trim(),
                customerPhone: phone.trim() || undefined,
                items: items.map((item) => ({
                    productId: item.productId,
                    variantId: item.variantId,
                    quantity: item.quantity,
                    price: item.price
                }))
            })

            if (!result.success) {
                throw new Error(result.error || CHECKOUT_FAILED_MESSAGE)
            }

            clearCart()
            router.push(`/store/${resolvedParams.slug}/payment/${result.orderId}`)
        } catch (submitError) {
            const message = submitError instanceof Error ? submitError.message : CHECKOUT_ERROR_MESSAGE
            setError(message || CHECKOUT_ERROR_MESSAGE)
        } finally {
            setSubmitting(false)
        }
    }, [clearCart, email, isFormValid, items, name, phone, resolvedParams.slug, router])

    const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        await submitCheckout()
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
            </div>
        )
    }

    if (items.length === 0) {
        return (
            <StorefrontLayout
                slug={resolvedParams.slug}
                storeName={storeName}
                storeUsername={storeUsername}
                storeLogo={storeLogo}
                telegramLink={telegramLink}
            >
                <div className="min-h-[80vh] flex flex-col items-center justify-center px-4 py-12">
                    <ShoppingBag className="w-20 h-20 text-gray-400 mb-6" />
                    <h1 className="text-2xl font-bold text-white mb-2">Keranjang Kosong</h1>
                    <p className="text-gray-400 mb-6">Belum ada produk di keranjang Anda</p>
                    <Link
                        href={`/store/${resolvedParams.slug}/products`}
                        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
                    >
                        Mulai Belanja
                    </Link>
                </div>
            </StorefrontLayout>
        )
    }

    return (
        <StorefrontLayout
            slug={resolvedParams.slug}
            storeName={storeName}
            storeUsername={storeUsername}
            storeLogo={storeLogo}
            telegramLink={telegramLink}
        >
            <div className="max-w-6xl mx-auto px-4 py-8 pb-32">
                <Link
                    href={`/store/${resolvedParams.slug}/products`}
                    className="inline-flex items-center text-gray-400 hover:text-white mb-6 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Lanjut Belanja
                </Link>

                <h1 className="text-2xl font-bold text-white mb-8">Checkout</h1>

                {error && (
                    <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                        <p className="text-red-400">{error}</p>
                    </div>
                )}

                <div className="grid lg:grid-cols-3 gap-8">
                    <div className="lg:col-span-2 space-y-6">
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                            <h2 className="text-lg font-bold text-white mb-4">Produk ({items.length})</h2>

                            <div className="space-y-4">
                                {items.map((item) => (
                                    <div key={`${item.productId}-${item.variantId || 'no-variant'}`} className="flex gap-4 p-4 bg-slate-700/30 rounded-lg">
                                        <div className="w-20 h-20 flex-shrink-0 bg-slate-700 rounded-lg overflow-hidden relative">
                                            {item.productImage ? (
                                                <Image src={item.productImage} alt={item.productName} fill sizes="80px" className="object-cover" />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center">
                                                    <ShoppingBag className="w-8 h-8 text-slate-500" />
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <h4 className="font-semibold text-white truncate">{item.productName}</h4>
                                            {item.variantName && <p className="text-sm text-gray-400 mt-0.5">{item.variantName}</p>}
                                            <p className="text-blue-400 font-bold mt-1">{formatPrice(item.price)}</p>

                                            <div className="flex items-center justify-between mt-3">
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => updateQuantity(item.productId, item.quantity - 1, item.variantId)}
                                                        disabled={item.quantity <= 1}
                                                        className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-600 hover:bg-slate-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                    >
                                                        <Minus className="w-4 h-4 text-white" />
                                                    </button>
                                                    <span className="w-10 text-center font-semibold text-white">{item.quantity}</span>
                                                    <button
                                                        onClick={() => updateQuantity(item.productId, item.quantity + 1, item.variantId)}
                                                        disabled={item.quantity >= item.stock}
                                                        className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-600 hover:bg-slate-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                    >
                                                        <Plus className="w-4 h-4 text-white" />
                                                    </button>
                                                </div>
                                                <button
                                                    onClick={() => removeItem(item.productId, item.variantId)}
                                                    className="p-2 hover:bg-red-500/20 rounded-lg transition-colors"
                                                >
                                                    <Trash2 className="w-4 h-4 text-red-400" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="text-right">
                                            <p className="text-sm text-gray-400">Subtotal</p>
                                            <p className="font-bold text-white">{formatPrice(item.price * item.quantity)}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                            <h2 className="text-lg font-bold text-white mb-4">Informasi Pembeli</h2>

                            <form onSubmit={handleFormSubmit} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">
                                        Nama Lengkap <span className="text-red-400">*</span>
                                    </label>
                                    <div className="relative">
                                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                        <input
                                            type="text"
                                            value={name}
                                            onChange={(event) => setName(event.target.value)}
                                            placeholder="Masukkan nama Anda"
                                            required
                                            className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">
                                        Email <span className="text-red-400">*</span>
                                    </label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(event) => setEmail(event.target.value)}
                                            placeholder="email@contoh.com"
                                            required
                                            className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        />
                                    </div>
                                    <p className="text-xs text-gray-500 mt-1">Invoice akan dikirim ke email ini</p>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">
                                        No. WhatsApp <span className="text-gray-500">(opsional)</span>
                                    </label>
                                    <div className="relative">
                                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                        <input
                                            type="tel"
                                            value={phone}
                                            onChange={(event) => setPhone(event.target.value)}
                                            placeholder="08xxxxxxxxxx"
                                            className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={submitting || !isFormValid}
                                    className="lg:hidden w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white rounded-lg font-bold uppercase tracking-wide transition-colors"
                                >
                                    {submitting ? 'Memproses...' : 'Lanjut ke Pembayaran'}
                                </button>
                            </form>
                        </div>
                    </div>

                    <div className="lg:col-span-1">
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6 sticky top-4">
                            <h2 className="text-lg font-bold text-white mb-4">Ringkasan Pesanan</h2>

                            <div className="space-y-3 mb-6">
                                {summaryItems.map((item) => (
                                    <div key={item.key} className="flex justify-between text-sm">
                                        <span className="text-gray-400 truncate pr-4">{item.label}</span>
                                        <span className="text-white font-medium">{formatPrice(item.subtotal)}</span>
                                    </div>
                                ))}
                            </div>

                            <div className="border-t border-slate-700 pt-4 space-y-2">
                                <div className="flex justify-between">
                                    <span className="text-gray-400">Subtotal</span>
                                    <span className="text-white font-medium">{formatPrice(subtotal)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-400">Biaya Admin</span>
                                    <span className="text-gray-400 text-sm">dihitung saat pembayaran</span>
                                </div>
                            </div>

                            <div className="border-t border-slate-700 mt-4 pt-4">
                                <div className="flex justify-between items-center">
                                    <span className="text-lg font-bold text-white">Total</span>
                                    <span className="text-2xl font-bold text-blue-400">{formatPrice(subtotal)}</span>
                                </div>
                            </div>

                            <button
                                onClick={submitCheckout}
                                disabled={submitting || !isFormValid}
                                className="hidden lg:flex w-full mt-6 py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white rounded-lg font-bold uppercase tracking-wide justify-center items-center gap-2 transition-colors"
                            >
                                {submitting ? 'Memproses...' : 'Lanjut ke Pembayaran'}
                            </button>

                            <p className="text-xs text-gray-500 text-center mt-4">
                                Dengan melanjutkan, Anda menyetujui syarat & ketentuan yang berlaku
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </StorefrontLayout>
    )
}
