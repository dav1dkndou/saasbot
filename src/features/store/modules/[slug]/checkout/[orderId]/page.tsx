'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    Copy,
    Loader2,
    QrCode,
    RefreshCw,
    ShoppingBag,
    XCircle
} from 'lucide-react'
import { toast } from 'sonner'

const PAYMENT_STATUS_SUCCESS = new Set(['paid', 'completed', 'success'])
const PAYMENT_STATUS_PAID = new Set(['paid', 'completed'])
const PAYMENT_POLL_INTERVAL_MS = 10000
const COUNTDOWN_INTERVAL_MS = 1000
const COPY_RESET_TIMEOUT_MS = 2000
const PAYMENT_FETCH_ERROR = 'Gagal memuat data pembayaran'
const PAYMENT_CHECK_ERROR = 'Gagal mengecek status pembayaran'
const PAYMENT_LOAD_ERROR = 'Gagal memuat pembayaran'

interface PaymentItem {
    name: string
    quantity: number
    price: number
    total: number
}

interface PaymentData {
    id: string
    invoice: string
    store_name: string
    customer_email: string
    total_amount: number
    payment_fee: number
    total_with_fee: number
    payment_status: string
    payment_method: string
    items: PaymentItem[]
    qr_link: string | null
    payment_link: string | null
    expired_at: string
}

interface PaymentResponse {
    success: boolean
    payment: PaymentData
    error?: string
}

interface CheckStatusResponse {
    success: boolean
    payment_status?: string
    error?: string
}

const CURRENCY_FORMATTER = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
})

function isPaymentSuccessful(status: string): boolean {
    return PAYMENT_STATUS_SUCCESS.has(status.toLowerCase())
}

function isExpired(expiredAt: string): boolean {
    return new Date(expiredAt).getTime() < Date.now()
}

function formatCurrency(amount: number): string {
    return CURRENCY_FORMATTER.format(amount)
}

function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
}

function calculateTimeLeft(expiredAt?: string): number {
    if (!expiredAt) {
        return 0
    }

    const expiresAt = new Date(expiredAt).getTime()
    const now = Date.now()
    return Math.max(0, Math.floor((expiresAt - now) / 1000))
}

function getShortOrderId(orderId: string): string {
    return orderId.substring(0, 8).toUpperCase()
}

export default function PaymentPage({
    params
}: {
    params: Promise<{ slug: string; orderId: string }>
}) {
    const resolvedParams = use(params)

    const [loading, setLoading] = useState(true)
    const [payment, setPayment] = useState<PaymentData | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [timeLeft, setTimeLeft] = useState(0)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [copied, setCopied] = useState(false)

    const shortOrderId = useMemo(() => getShortOrderId(resolvedParams.orderId), [resolvedParams.orderId])

    const copyInvoice = useCallback(() => {
        if (!payment?.invoice) {
            return
        }

        void navigator.clipboard.writeText(payment.invoice)
        setCopied(true)
        toast.success('Invoice berhasil disalin!')
        setTimeout(() => setCopied(false), COPY_RESET_TIMEOUT_MS)
    }, [payment?.invoice])

    const fetchPayment = useCallback(
        async (showLoader = false) => {
            try {
                if (showLoader) {
                    setIsRefreshing(true)
                }

                const response = await fetch(`/api/storefront/orders/${resolvedParams.orderId}/payment`)
                const data = (await response.json()) as PaymentResponse

                if (!response.ok || !data.success) {
                    throw new Error(data.error || PAYMENT_FETCH_ERROR)
                }

                setPayment(data.payment)
                setError(null)
                setTimeLeft(calculateTimeLeft(data.payment.expired_at))
            } catch (fetchError) {
                setError(fetchError instanceof Error ? fetchError.message : PAYMENT_LOAD_ERROR)
            } finally {
                setLoading(false)
                if (showLoader) {
                    setIsRefreshing(false)
                }
            }
        },
        [resolvedParams.orderId]
    )

    const requestPaymentStatus = useCallback(async (): Promise<CheckStatusResponse> => {
        const response = await fetch('/api/storefront/orders/check-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: resolvedParams.orderId })
        })

        return (await response.json()) as CheckStatusResponse
    }, [resolvedParams.orderId])

    const checkPaymentStatus = useCallback(async () => {
        try {
            setIsRefreshing(true)
            const statusResponse = await requestPaymentStatus()

            if (!statusResponse.success) {
                throw new Error(statusResponse.error || PAYMENT_CHECK_ERROR)
            }

            if (statusResponse.payment_status && PAYMENT_STATUS_PAID.has(statusResponse.payment_status)) {
                toast.success('Pembayaran berhasil!')
                await fetchPayment(false)
                return
            }

            toast.info('Menunggu pembayaran...')
            await fetchPayment(false)
        } catch {
            toast.error(PAYMENT_CHECK_ERROR)
        } finally {
            setIsRefreshing(false)
        }
    }, [fetchPayment, requestPaymentStatus])

    useEffect(() => {
        fetchPayment()
    }, [fetchPayment])

    useEffect(() => {
        if (!payment || isPaymentSuccessful(payment.payment_status) || isExpired(payment.expired_at)) {
            return
        }

        const pollInterval = setInterval(async () => {
            try {
                await requestPaymentStatus()
            } catch {
                return
            }

            await fetchPayment(false)
        }, PAYMENT_POLL_INTERVAL_MS)

        return () => clearInterval(pollInterval)
    }, [fetchPayment, payment, requestPaymentStatus])

    useEffect(() => {
        if (timeLeft <= 0) {
            return
        }

        const timer = setInterval(() => {
            setTimeLeft((current) => Math.max(0, current - 1))
        }, COUNTDOWN_INTERVAL_MS)

        return () => clearInterval(timer)
    }, [timeLeft])

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="text-center">
                    <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
                    <p className="text-gray-400">Memuat pembayaran...</p>
                </div>
            </div>
        )
    }

    if (error || !payment) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
                <div className="bg-slate-800/50 border border-slate-700 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                    <h1 className="text-2xl font-bold text-white mb-2">Pesanan Tidak Ditemukan</h1>
                    <p className="text-gray-400 mb-6">{error || 'Pesanan yang Anda cari tidak tersedia.'}</p>
                    <Link
                        href={`/store/${resolvedParams.slug}`}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        <ArrowLeft className="w-5 h-5" />
                        Kembali ke Toko
                    </Link>
                </div>
            </div>
        )
    }

    if (isPaymentSuccessful(payment.payment_status)) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
                <div className="bg-slate-800/50 border border-slate-700 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <div className="mb-6">
                        <div className="w-20 h-20 mx-auto mb-4 bg-green-500/20 rounded-full flex items-center justify-center">
                            <CheckCircle2 className="w-12 h-12 text-green-500" />
                        </div>
                        <h1 className="text-3xl font-bold text-white mb-2">Pembayaran Berhasil!</h1>
                    </div>

                    <div className="bg-slate-700/50 border border-slate-600 rounded-lg p-4 mb-6">
                        <div className="flex items-center justify-center gap-2 mb-3">
                            <div className="px-3 py-1 bg-green-500/20 border border-green-500/30 rounded-lg">
                                <div className="flex items-center gap-2">
                                    <Check className="w-4 h-4 text-green-400" />
                                    <span className="text-sm font-semibold text-green-400">LUNAS</span>
                                </div>
                            </div>
                        </div>
                        <p className="text-sm text-gray-400 mb-1">Nomor Pesanan</p>
                        <p className="font-mono text-sm text-white break-all mb-3">#{shortOrderId}</p>
                        <p className="text-sm text-gray-400 mb-1">Total Dibayar</p>
                        <p className="text-2xl font-bold text-green-400">{formatCurrency(payment.total_with_fee)}</p>
                    </div>

                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 mb-6">
                        <p className="text-blue-400 text-sm">Detail pesanan dan PIN telah dikirim ke email Anda</p>
                    </div>

                    <Link
                        href={`/store/${resolvedParams.slug}/invoice/${payment.id}`}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors w-full justify-center"
                    >
                        <ShoppingBag className="w-5 h-5" />
                        Lihat Detail Pesanan
                    </Link>
                </div>
            </div>
        )
    }

    if (timeLeft === 0 || isExpired(payment.expired_at)) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
                <div className="bg-slate-800/50 border border-slate-700 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <Clock className="w-16 h-16 text-orange-500 mx-auto mb-4" />
                    <h1 className="text-2xl font-bold text-white mb-2">Pembayaran Kadaluarsa</h1>
                    <p className="text-gray-400 mb-6">Waktu pembayaran telah habis. Silakan buat pesanan baru.</p>
                    <Link
                        href={`/store/${resolvedParams.slug}/cart`}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        <ArrowLeft className="w-5 h-5" />
                        Kembali ke Keranjang
                    </Link>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-8 px-4">
            <div className="max-w-md mx-auto">
                <div className="bg-blue-600 rounded-t-2xl shadow-xl p-6">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
                            <ShoppingBag className="w-6 h-6 text-white" />
                        </div>
                        <div className="flex-1">
                            <h1 className="text-xl font-bold text-white">{payment.store_name}</h1>
                            <p className="text-sm text-blue-100">Pembayaran</p>
                        </div>
                    </div>
                </div>

                <div className="bg-slate-800/50 border-x border-slate-700 shadow-xl p-6">
                    <div className="mb-6">
                        <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 flex items-center justify-between">
                            <p className="text-sm text-blue-400">
                                Order ID: <span className="font-mono">#{shortOrderId}</span>
                            </p>
                            <button onClick={copyInvoice} className="p-1.5 hover:bg-blue-500/20 rounded transition-colors">
                                {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-blue-400" />}
                            </button>
                        </div>
                    </div>

                    {payment.qr_link ? (
                        <div className="bg-white border-2 border-slate-600 rounded-xl p-6 mb-6">
                            <Image src={payment.qr_link} alt="QRIS Code" width={300} height={300} className="w-full h-auto" priority />
                        </div>
                    ) : (
                        <div className="bg-slate-700/50 border-2 border-slate-600 rounded-xl p-8 mb-6 text-center">
                            <QrCode className="w-16 h-16 text-gray-400 mx-auto mb-2" />
                            <p className="text-white/60 text-sm">QR Code sedang dimuat...</p>
                            <p className="text-white/40 text-xs">Mohon tunggu sebentar</p>
                        </div>
                    )}

                    <div className="bg-slate-700/50 border border-slate-600 rounded-lg p-4 mb-6">
                        <h3 className="text-sm font-semibold text-white mb-3">Ringkasan Pesanan</h3>
                        <div className="space-y-2 text-sm mb-3">
                            {payment.items.map((item, idx) => (
                                <div key={`${item.name}-${idx}`} className="flex justify-between items-center">
                                    <span className="text-gray-400 truncate flex-1 mr-2">
                                        {item.name} x{item.quantity}
                                    </span>
                                </div>
                            ))}
                        </div>
                        <div className="border-t border-slate-600 pt-2 space-y-2 text-sm">
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">Subtotal:</span>
                                <span className="text-white">{formatCurrency(payment.total_amount - (payment.payment_fee || 0))}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">Biaya Admin:</span>
                                <span className="text-white">{formatCurrency(payment.payment_fee)}</span>
                            </div>
                            <div className="flex justify-between items-center pt-2 border-t border-slate-600">
                                <span className="text-white font-semibold">Total Bayar:</span>
                                <span className="text-blue-400 font-bold text-lg">{formatCurrency(payment.total_with_fee)}</span>
                            </div>
                        </div>
                    </div>

                    <div className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-4 mb-6 text-center">
                        <div className="flex items-center justify-center gap-2 text-orange-400">
                            <Clock className="w-5 h-5" />
                            <span className="font-semibold">Waktu tersisa: {formatTime(timeLeft)}</span>
                        </div>
                    </div>

                    <button
                        onClick={checkPaymentStatus}
                        disabled={isRefreshing}
                        className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mb-4"
                    >
                        {isRefreshing ? (
                            <>
                                <Loader2 className="w-5 h-5 animate-spin" />
                                Mengecek pembayaran...
                            </>
                        ) : (
                            <>
                                <RefreshCw className="w-5 h-5" />
                                Cek Status Pembayaran
                            </>
                        )}
                    </button>

                    <div className="text-center text-sm text-gray-400">
                        <p className="mb-2">Scan QR code dengan aplikasi mobile banking Anda</p>
                        <p className="text-xs text-gray-500">Halaman akan otomatis terupdate setelah pembayaran berhasil</p>
                    </div>
                </div>

                <div className="bg-slate-800/50 border border-slate-700 rounded-b-2xl shadow-xl p-4 text-center">
                    <p className="text-xs text-gray-500">
                        Powered by <span className="font-semibold text-gray-400">{payment.store_name}</span>
                    </p>
                </div>

                <div className="mt-6 text-center">
                    <Link
                        href={`/store/${resolvedParams.slug}`}
                        className="inline-flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Kembali ke Toko
                    </Link>
                </div>
            </div>
        </div>
    )
}
