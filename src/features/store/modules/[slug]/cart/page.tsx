'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    AlertCircle,
    ArrowLeft,
    Info,
    Mail,
    ShoppingBag,
    ShoppingCart,
    Tag,
    Trash2,
    X
} from 'lucide-react'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import { useCart } from '@/contexts/cart'
import { useStore } from '@/contexts/store'
import { checkout, getPaymentMethods } from '@/features/store/api/storefrontApi'
import type { PaymentMethod } from '@/features/store/api/storefrontApi'

const CURRENCY_FORMATTER = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
})

const REQUIRED_EMAIL_MESSAGE = 'Email wajib diisi untuk pengiriman invoice'
const EMPTY_CART_MESSAGE = 'Keranjang kosong'
const CHECKOUT_ERROR_MESSAGE = 'Terjadi kesalahan saat checkout'

export default function CartPage({
    params
}: {
    params: Promise<{ slug: string }>
}) {
    const resolvedParams = use(params)
    const { storeData, loading } = useStore()

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
            </div>
        )
    }

    return (
        <StorefrontLayout
            slug={resolvedParams.slug}
            storeName={storeData?.store.name ?? 'Store'}
            storeUsername={storeData?.bot.username ?? ''}
            storeLogo={storeData?.store.logo_url ?? undefined}
            telegramLink={storeData?.bot.telegram_link ?? undefined}
        >
            <CartContent slug={resolvedParams.slug} />
        </StorefrontLayout>
    )
}

function CartContent({ slug }: { slug: string }) {
    const router = useRouter()
    const { items, removeItem, updateQuantity, getTotal, clearCart, getItemCount } = useCart()

    const [email, setEmail] = useState('')
    const [voucher, setVoucher] = useState('')
    const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([])
    const [selectedPayment, setSelectedPayment] = useState('')
    const [loadingMethods, setLoadingMethods] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [showConfirmModal, setShowConfirmModal] = useState(false)

    const subtotal = getTotal()

    const selectedMethod = useMemo(
        () => paymentMethods.find((method) => method.id === selectedPayment),
        [paymentMethods, selectedPayment]
    )

    const paymentFee = useMemo(() => {
        if (!selectedMethod) {
            return 0
        }

        if (selectedMethod.code === 'QRISREALTIME') {
            const sekalipayFee = Math.ceil((subtotal * 0.1) / 100 + 30)
            const afterSekalipay = subtotal + sekalipayFee
            const tokopayFee = Math.ceil((afterSekalipay * 1.7) / 100)
            return sekalipayFee + tokopayFee
        }

        return Math.ceil(selectedMethod.fixedFee + (subtotal * selectedMethod.percentFee) / 100)
    }, [selectedMethod, subtotal])

    const totalWithFee = subtotal + paymentFee
    const selectedMethodName = selectedMethod?.name ?? 'QRIS'

    const formatPrice = useCallback((price: number) => CURRENCY_FORMATTER.format(price), [])

    const validateCheckoutInput = useCallback((): string | null => {
        if (!email.trim()) {
            return REQUIRED_EMAIL_MESSAGE
        }

        if (items.length === 0) {
            return EMPTY_CART_MESSAGE
        }

        return null
    }, [email, items.length])

    const loadPaymentMethods = useCallback(async () => {
        try {
            const result = await getPaymentMethods()
            if (result.success && result.methods.length > 0) {
                setPaymentMethods(result.methods)
                setSelectedPayment(result.methods[0].id)
            }
        } finally {
            setLoadingMethods(false)
        }
    }, [])

    useEffect(() => {
        loadPaymentMethods()
    }, [loadPaymentMethods])

    const handleCheckoutClick = () => {
        const validationMessage = validateCheckoutInput()
        if (!selectedPayment) {
            setError('Pilih metode pembayaran terlebih dahulu')
            return
        }
        if (validationMessage) {
            setError(validationMessage)
            return
        }

        setError(null)
        setShowConfirmModal(true)
    }

    const handleCheckout = async () => {
        const validationMessage = validateCheckoutInput()
        if (validationMessage) {
            setError(validationMessage)
            return
        }

        setError(null)
        setSubmitting(true)

        try {
            const normalizedEmail = email.trim()
            const result = await checkout({
                storeSlug: slug,
                customerEmail: normalizedEmail,
                customerName: normalizedEmail.split('@')[0],
                paymentMethodId: selectedPayment,
                voucher: voucher || undefined,
                items: items.map((item) => ({
                    productId: item.productId,
                    variantId: item.variantId,
                    quantity: item.quantity,
                    price: item.price
                }))
            })

            if (!result.success) {
                throw new Error(result.error || 'Checkout failed')
            }

            clearCart()
            setShowConfirmModal(false)
            router.push(result.redirectUrl || `/store/${slug}/checkout/${result.orderId}`)
        } catch (checkoutError) {
            const message = checkoutError instanceof Error ? checkoutError.message : String(checkoutError)
            setError(message || CHECKOUT_ERROR_MESSAGE)
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="max-w-4xl mx-auto px-4 py-6 pb-40">
            <Link
                href={`/store/${slug}/products`}
                className="inline-flex items-center gap-2 text-gray-400 hover:text-white mb-4 transition-colors"
            >
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Produk
            </Link>

            <div className="bg-blue-600/20 border border-blue-500/30 rounded-lg p-4 mb-6 flex items-start gap-3">
                <Info className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
                <div>
                    <p className="text-blue-300 font-medium">Informasi</p>
                    <p className="text-blue-200/80 text-sm">
                        Cek kembali produk yang akan dibeli dan langsung checkout. Jangan lupa isi email untuk pengiriman!
                    </p>
                </div>
            </div>

            {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <ShoppingBag className="w-20 h-20 text-gray-600 mb-6" />
                    <h2 className="text-xl font-bold text-white mb-2">Keranjang Kosong</h2>
                    <p className="text-gray-400 mb-6">Belum ada produk di keranjang Anda</p>
                    <Link
                        href={`/store/${slug}/products`}
                        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
                    >
                        Mulai Belanja
                    </Link>
                </div>
            ) : (
                <>
                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-5 mb-6">
                        <h2 className="text-white font-bold mb-4">Periksa Keranjang</h2>

                        <div className="space-y-3">
                            {items.map((item) => (
                                <div
                                    key={`${item.productId}-${item.variantId || 'no-variant'}`}
                                    className="bg-slate-700/30 rounded-lg p-3"
                                >
                                    <div className="flex gap-3">
                                        <div className="w-14 h-14 flex-shrink-0 bg-slate-700 rounded-lg overflow-hidden relative">
                                            {item.productImage ? (
                                                <Image src={item.productImage} alt={item.productName} fill sizes="56px" className="object-cover" />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center">
                                                    <ShoppingBag className="w-6 h-6 text-slate-500" />
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-semibold text-white text-sm truncate">
                                                {item.productName}
                                                {item.variantName && ` - ${item.variantName}`}
                                            </h3>
                                            <p className="text-xs text-gray-400 mt-0.5">
                                                {formatPrice(item.price)} x {item.quantity} = {formatPrice(item.price * item.quantity)}
                                            </p>

                                            <div className="flex items-center gap-2 mt-2">
                                                <button
                                                    onClick={() => updateQuantity(item.productId, item.quantity - 1, item.variantId)}
                                                    disabled={item.quantity <= 1}
                                                    className="w-6 h-6 flex items-center justify-center rounded bg-slate-600 hover:bg-slate-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs"
                                                >
                                                    −
                                                </button>
                                                <span className="w-8 text-center font-semibold text-white text-sm">{item.quantity}</span>
                                                <button
                                                    onClick={() => updateQuantity(item.productId, item.quantity + 1, item.variantId)}
                                                    disabled={item.quantity >= item.stock}
                                                    className="w-6 h-6 flex items-center justify-center rounded bg-slate-600 hover:bg-slate-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs"
                                                >
                                                    +
                                                </button>
                                            </div>
                                        </div>

                                        <button
                                            onClick={() => removeItem(item.productId, item.variantId)}
                                            className="p-1.5 hover:bg-red-500/20 rounded transition-colors self-start"
                                        >
                                            <Trash2 className="w-4 h-4 text-red-400" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-700">
                            <span className="text-gray-400 text-sm">Total Item: {getItemCount()}</span>
                            <div className="text-right">
                                <span className="text-gray-400 text-sm">Subtotal </span>
                                <span className="text-white font-bold">{formatPrice(subtotal)}</span>
                            </div>
                        </div>
                    </div>

                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-5 mb-6">
                        <h2 className="text-white font-bold mb-4 flex items-center gap-2">
                            <Tag className="w-5 h-5 text-yellow-500" />
                            Gunakan Voucher
                        </h2>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={voucher}
                                onChange={(event) => setVoucher(event.target.value.toUpperCase())}
                                placeholder="Masukkan kode voucher..."
                                className="flex-1 px-4 py-2.5 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                            />
                            <button className="px-4 py-2.5 border border-blue-500 text-blue-400 hover:bg-blue-500/10 rounded-lg font-medium text-sm transition-colors">
                                Gunakan
                            </button>
                        </div>
                        <p className="text-xs text-gray-500 mt-2">Masukkan kode voucher untuk mendapatkan diskon.</p>
                    </div>

                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-5 mb-6">
                        <h2 className="text-white font-bold mb-4 flex items-center gap-2">
                            <Mail className="w-5 h-5 text-blue-400" />
                            Email Pengiriman
                        </h2>
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="email@contoh.com"
                            required
                            className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                        <p className="text-xs text-gray-500 mt-2">Invoice dan detail pesanan akan dikirim ke email ini.</p>
                    </div>

                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-5 mb-6">
                        <h2 className="text-white font-bold mb-4">Pilih Pembayaran</h2>

                        {loadingMethods ? (
                            <div className="flex items-center justify-center py-4">
                                <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-blue-500"></div>
                            </div>
                        ) : paymentMethods.length === 0 ? (
                            <p className="text-gray-400 text-sm">Tidak ada metode pembayaran tersedia</p>
                        ) : (
                            <div className="space-y-2">
                                {paymentMethods.map((method) => (
                                    <button
                                        key={method.id}
                                        onClick={() => setSelectedPayment(method.id)}
                                        className={`w-full flex items-center gap-3 p-4 rounded-lg border transition-all ${selectedPayment === method.id
                                            ? 'border-blue-500 bg-blue-500/10'
                                            : 'border-slate-600 hover:border-slate-500 bg-slate-700/20'
                                            }`}
                                    >
                                        <div
                                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedPayment === method.id ? 'border-blue-500' : 'border-gray-500'
                                                }`}
                                        >
                                            {selectedPayment === method.id && <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />}
                                        </div>
                                        <div className="flex-1 text-left">
                                            <p className="font-medium text-white text-sm">{method.name}</p>
                                            <p className="text-xs text-gray-400">{method.description}</p>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {error && (
                        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg flex items-start gap-3">
                            <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                            <p className="text-red-400 text-sm">{error}</p>
                        </div>
                    )}

                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-5 mb-24">
                        <div className="flex justify-between text-sm mb-2">
                            <span className="text-gray-400">Subtotal</span>
                            <span className="text-white">{formatPrice(subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-sm mb-3">
                            <span className="text-gray-400">Biaya Admin</span>
                            <span className="text-white">{formatPrice(paymentFee)}</span>
                        </div>
                        <div className="flex justify-between items-center mb-4 pt-3 border-t border-slate-700">
                            <span className="text-gray-300 font-medium">Total Bayar</span>
                            <span className="text-2xl font-bold text-blue-400">{formatPrice(totalWithFee)}</span>
                        </div>

                        <button
                            onClick={handleCheckoutClick}
                            disabled={submitting || !email || !selectedPayment || items.length === 0}
                            className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white rounded-lg font-bold uppercase tracking-wide transition-all flex items-center justify-center gap-2"
                        >
                            <ShoppingCart className="w-5 h-5" />
                            {!email ? 'Isi Email Dulu' : 'Checkout Sekarang'}
                        </button>
                    </div>
                </>
            )}

            {showConfirmModal && (
                <>
                    <div className="fixed inset-0 bg-black/60 z-50" onClick={() => setShowConfirmModal(false)} />

                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-md shadow-2xl">
                            <div className="flex items-center justify-between p-4 border-b border-slate-700">
                                <h3 className="text-lg font-bold text-white">Konfirmasi Checkout</h3>
                                <button
                                    onClick={() => setShowConfirmModal(false)}
                                    className="p-1 hover:bg-slate-700 rounded-lg transition-colors"
                                >
                                    <X className="w-5 h-5 text-gray-400" />
                                </button>
                            </div>

                            <div className="p-4 space-y-4">
                                <p className="text-gray-300 text-sm">
                                    Pastikan data pesanan Anda sudah benar sebelum melanjutkan pembayaran.
                                </p>

                                <div className="bg-slate-700/50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-2">Produk ({items.length} item)</p>
                                    <div className="max-h-32 overflow-y-auto space-y-2 pr-1">
                                        {items.map((item) => (
                                            <div key={`${item.productId}-${item.variantId || 'no-variant'}-confirm`} className="flex justify-between items-start text-sm">
                                                <div className="flex-1 min-w-0 mr-2">
                                                    <p className="text-white truncate">
                                                        {item.productName}
                                                        {item.variantName && <span className="text-gray-400"> - {item.variantName}</span>}
                                                    </p>
                                                    <p className="text-xs text-gray-500">x{item.quantity}</p>
                                                </div>
                                                <span className="text-white whitespace-nowrap">{formatPrice(item.price * item.quantity)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="bg-slate-700/50 rounded-lg p-3 space-y-2">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-400">Email</span>
                                        <span className="text-white truncate ml-4">{email}</span>
                                    </div>
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-400">Metode Bayar</span>
                                        <span className="text-white">{selectedMethodName}</span>
                                    </div>
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-400">Subtotal</span>
                                        <span className="text-white">{formatPrice(subtotal)}</span>
                                    </div>
                                    <div className="flex justify-between text-sm">
                                        <span className="text-gray-400">Biaya Admin</span>
                                        <span className="text-white">{formatPrice(paymentFee)}</span>
                                    </div>
                                    <div className="flex justify-between text-sm pt-2 border-t border-slate-600">
                                        <span className="text-gray-300 font-medium">Total Bayar</span>
                                        <span className="text-blue-400 font-bold">{formatPrice(totalWithFee)}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="p-4 border-t border-slate-700 flex gap-3">
                                <button
                                    onClick={() => setShowConfirmModal(false)}
                                    disabled={submitting}
                                    className="flex-1 py-3 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={handleCheckout}
                                    disabled={submitting}
                                    className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-600/50 text-white rounded-lg font-bold transition-colors flex items-center justify-center gap-2"
                                >
                                    {submitting ? (
                                        <>
                                            <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent"></div>
                                            <span>Memproses...</span>
                                        </>
                                    ) : (
                                        'Ya, Lanjutkan'
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
