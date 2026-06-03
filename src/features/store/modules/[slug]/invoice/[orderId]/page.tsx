'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
    ArrowLeft,
    Calendar,
    CheckCircle,
    Copy,
    CreditCard,
    Download,
    Eye,
    EyeOff,
    FileText,
    Lock,
    Mail,
    Package,
    RefreshCw,
    User
} from 'lucide-react'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'
import { toast } from 'sonner'
import { useStore } from '@/contexts/store'
import { resendOrderPin, verifyOrderPin, type OrderData } from '@/features/store/api/storefrontApi'

const ACCOUNTS_PER_PAGE = 10
const RESEND_COOLDOWN_SECONDS = 60
const COPY_RESET_MS = 2000

type BooleanRecord = Record<string, boolean>
type NumberRecord = Record<string, number>

function formatPrice(price: number): string {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(price)
}

function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString('id-ID', {
        dateStyle: 'long',
        timeStyle: 'short'
    })
}

function getMetadataNumber(metadata: Record<string, unknown> | null, key: string, fallback: number): number {
    const value = metadata?.[key]
    if (typeof value === 'number') {
        return value
    }

    return fallback
}

function getMetadataString(metadata: Record<string, unknown> | null, key: string): string | null {
    const value = metadata?.[key]
    if (typeof value === 'string' && value) {
        return value
    }

    return null
}

export default function InvoicePage({
    params
}: {
    params: Promise<{ slug: string; orderId: string }>
}) {
    const resolvedParams = use(params)
    const { storeData } = useStore()

    const [loading, setLoading] = useState(false)
    const [verifying, setVerifying] = useState(false)
    const [isVerified, setIsVerified] = useState(false)
    const [checkingSession, setCheckingSession] = useState(true)
    const [pin, setPin] = useState('')
    const [error, setError] = useState('')
    const [order, setOrder] = useState<OrderData | null>(null)
    const [showPasswords, setShowPasswords] = useState<BooleanRecord>({})
    const [copiedFields, setCopiedFields] = useState<BooleanRecord>({})
    const [resendingPin, setResendingPin] = useState(false)
    const [resendCooldown, setResendCooldown] = useState(0)
    const [resendEmail, setResendEmail] = useState('')
    const [accountPages, setAccountPages] = useState<NumberRecord>({})

    const storeName = storeData?.store.name || 'Store'
    const storeUsername = storeData?.bot.username || ''
    const storeLogo = storeData?.store.logo_url || undefined
    const telegramLink = storeData?.bot.telegram_link || undefined

    const verifyWithPin = useCallback(
        async (pinToVerify: string, isAutoVerify = false) => {
            setError('')
            if (!isAutoVerify) {
                setVerifying(true)
            }

            try {
                const result = await verifyOrderPin(resolvedParams.orderId, pinToVerify)

                if (!result.success || !result.order) {
                    setError(result.error || 'Invalid PIN')
                    sessionStorage.removeItem(`order_pin_${resolvedParams.orderId}`)
                    return
                }

                setOrder(result.order)
                setIsVerified(true)
                sessionStorage.setItem(`order_pin_${resolvedParams.orderId}`, pinToVerify)
            } catch (verificationError) {
                setError(
                    (verificationError instanceof Error ? verificationError.message : 'Failed to verify PIN. Please try again.') ||
                    'Failed to verify PIN. Please try again.'
                )
                sessionStorage.removeItem(`order_pin_${resolvedParams.orderId}`)
            } finally {
                setVerifying(false)
                setCheckingSession(false)
            }
        },
        [resolvedParams.orderId]
    )

    useEffect(() => {
        const cachedPin = sessionStorage.getItem(`order_pin_${resolvedParams.orderId}`)
        if (cachedPin) {
            void verifyWithPin(cachedPin, true)
            return
        }

        setCheckingSession(false)
    }, [resolvedParams.orderId, verifyWithPin])

    useEffect(() => {
        if (resendCooldown <= 0) {
            return
        }

        const timer = setTimeout(() => setResendCooldown((value) => value - 1), 1000)
        return () => clearTimeout(timer)
    }, [resendCooldown])

    const handleVerifyPIN = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        await verifyWithPin(pin)
    }

    const handleResendPin = async () => {
        if (resendCooldown > 0) {
            return
        }

        setResendingPin(true)
        try {
            const result = await resendOrderPin(resolvedParams.orderId)
            if (!result.success) {
                toast.error(result.error || 'Gagal mengirim email')
                return
            }

            toast.success('Email berhasil dikirim! Cek inbox Anda.')
            setResendCooldown(RESEND_COOLDOWN_SECONDS)
        } catch (resendError) {
            toast.error((resendError instanceof Error ? resendError.message : 'Terjadi kesalahan saat mengirim email') || 'Terjadi kesalahan saat mengirim email')
        } finally {
            setResendingPin(false)
        }
    }

    const copyToClipboard = useCallback(async (text: string, fieldKey: string) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopiedFields((current) => ({ ...current, [fieldKey]: true }))
            setTimeout(() => {
                setCopiedFields((current) => ({ ...current, [fieldKey]: false }))
            }, COPY_RESET_MS)
        } catch {
            toast.error('Gagal menyalin teks')
        }
    }, [])

    const togglePasswordVisibility = (fieldKey: string) => {
        setShowPasswords((current) => ({ ...current, [fieldKey]: !current[fieldKey] }))
    }

    const customerFee = useMemo(() => {
        if (!order) {
            return 0
        }

        return getMetadataNumber(order.metadata, 'customer_fee', getMetadataNumber(order.metadata, 'payment_fee', 0))
    }, [order])

    const totalWithFee = useMemo(() => {
        if (!order) {
            return 0
        }

        return getMetadataNumber(order.metadata, 'total_with_fee', order.total_amount)
    }, [order])

    const paidAt = useMemo(() => {
        if (!order) {
            return null
        }

        return getMetadataString(order.metadata, 'paid_at')
    }, [order])

    const handleDownloadTXT = () => {
        if (!order) {
            return
        }

        try {
            setLoading(true)

            const formattedDate = new Date(order.created_at).toLocaleString('id-ID')
            let txtContent = `=== DETAIL AKUN - ORDER ${order.id} ===\n`

            order.items.forEach((item) => {
                txtContent += `Produk: ${item.product_name}${item.variant_name ? ` - ${item.variant_name}` : ''}\n`
                txtContent += `Jumlah: ${item.quantity}\n`
                txtContent += `Harga: ${formatPrice(item.total)}\n`
            })

            txtContent += `Total: ${formatPrice(totalWithFee)}\n`
            txtContent += `Tanggal: ${formattedDate}\n\n`

            if (order.digital_accounts && order.digital_accounts.length > 0) {
                order.digital_accounts.forEach((product) => {
                    txtContent += `--- ${product.product_name}${product.variant_name ? ` (${product.variant_name})` : ''} ---\n`
                    product.accounts.forEach((account) => {
                        txtContent += `Email: ${account.email} - Password: ${account.password}${account.notes ? ` (${account.notes})` : ''}\n`
                    })
                    txtContent += '\n'
                })
            }

            const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' })
            const url = window.URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = `akun-${order.order_number || order.id}.txt`
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            window.URL.revokeObjectURL(url)

            toast.success('File berhasil diunduh!')
        } catch {
            toast.error('Gagal mengunduh file')
        } finally {
            setLoading(false)
        }
    }

    if (checkingSession) {
        return (
            <StorefrontLayout
                slug={resolvedParams.slug}
                storeName={storeName}
                storeUsername={storeUsername}
                storeLogo={storeLogo}
                telegramLink={telegramLink}
            >
                <div className="min-h-screen flex items-center justify-center px-4 py-12">
                    <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                        <p className="text-slate-400">Memuat...</p>
                    </div>
                </div>
            </StorefrontLayout>
        )
    }

    if (!isVerified) {
        return (
            <StorefrontLayout
                slug={resolvedParams.slug}
                storeName={storeName}
                storeUsername={storeUsername}
                storeLogo={storeLogo}
                telegramLink={telegramLink}
            >
                <div className="min-h-screen flex items-center justify-center px-4 py-12">
                    <div className="max-w-md w-full">
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8">
                            <div className="flex justify-center mb-6">
                                <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center">
                                    <Lock className="w-8 h-8 text-blue-400" />
                                </div>
                            </div>

                            <h1 className="text-2xl font-bold text-white text-center mb-2">Verifikasi PIN</h1>
                            <p className="text-slate-400 text-center mb-6">Masukkan PIN yang telah dikirim ke email Anda</p>

                            {error && (
                                <div className="bg-red-500/10 border border-red-500/50 rounded-lg p-3 mb-4">
                                    <p className="text-red-400 text-sm text-center">{error}</p>
                                </div>
                            )}

                            <form onSubmit={handleVerifyPIN} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-slate-300 mb-2">PIN Akses (6 digit)</label>
                                    <input
                                        type="text"
                                        value={pin}
                                        onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                                        placeholder="000000"
                                        maxLength={6}
                                        className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white text-center text-2xl tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                        required
                                        disabled={verifying}
                                    />
                                </div>

                                <button
                                    type="submit"
                                    disabled={verifying || pin.length !== 6}
                                    className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
                                >
                                    {verifying ? 'Memverifikasi...' : 'Verifikasi PIN'}
                                </button>
                            </form>

                            <div className="mt-6 pt-6 border-t border-slate-700">
                                <p className="text-slate-400 text-sm text-center mb-3">Tidak menerima email PIN?</p>
                                <div className="space-y-3">
                                    <input
                                        type="email"
                                        value={resendEmail}
                                        onChange={(event) => setResendEmail(event.target.value)}
                                        placeholder="Email alternatif (opsional)"
                                        className="w-full px-4 py-2 bg-slate-900/50 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder-slate-500"
                                    />
                                    <button
                                        onClick={handleResendPin}
                                        disabled={resendingPin || resendCooldown > 0}
                                        className="w-full px-4 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
                                    >
                                        {resendingPin ? (
                                            <>
                                                <RefreshCw className="w-4 h-4 animate-spin" />
                                                Mengirim...
                                            </>
                                        ) : resendCooldown > 0 ? (
                                            `Kirim ulang dalam ${resendCooldown}s`
                                        ) : (
                                            <>
                                                <Mail className="w-4 h-4" />
                                                Kirim Ulang ke Email Saya
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 text-center">
                            <Link href={`/store/${resolvedParams.slug}`} className="inline-flex items-center text-slate-400 hover:text-white text-sm">
                                <ArrowLeft className="w-4 h-4 mr-1" />
                                Kembali ke Toko
                            </Link>
                        </div>
                    </div>
                </div>
            </StorefrontLayout>
        )
    }

    if (!order) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <p className="text-slate-300">Memuat invoice...</p>
                </div>
            </div>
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
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <style jsx global>{`
          @media print {
            body { background: white !important; }
            .no-print { display: none !important; }
            .print-full-width { max-width: 100% !important; }
          }
        `}</style>

                <div className="flex justify-between items-center mb-6 no-print">
                    <Link href={`/store/${resolvedParams.slug}`} className="inline-flex items-center text-slate-400 hover:text-white">
                        <ArrowLeft className="w-5 h-5 mr-2" />
                        Kembali ke Toko
                    </Link>

                    <button
                        onClick={handleDownloadTXT}
                        disabled={loading || !order.digital_accounts || order.digital_accounts.length === 0}
                        className="inline-flex items-center px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
                    >
                        <Download className="w-5 h-5 mr-2" />
                        {loading ? 'Mengunduh...' : 'Download'}
                    </button>
                </div>

                <div className="bg-slate-800 text-slate-900 rounded-lg shadow-xl overflow-hidden print-full-width">
                    <div className="bg-gradient-to-r from-blue-600 to-blue-600 p-8 text-white">
                        <div className="flex justify-between items-start">
                            <div>
                                <h1 className="text-3xl font-bold mb-2">Faktur Pembelian</h1>
                                <div className="flex items-center gap-2">
                                    <p className="text-blue-100">Order #{order.order_number}</p>
                                    <button
                                        onClick={() => copyToClipboard(order.order_number || '', 'order-number')}
                                        className="p-1 hover:bg-blue-500/30 rounded transition-colors no-print"
                                        title="Copy Order Number"
                                    >
                                        <Copy className="w-4 h-4 text-blue-200" />
                                    </button>
                                    {copiedFields['order-number'] && <span className="text-xs text-green-300">Tersalin!</span>}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="bg-green-50 border-b border-green-200 p-4">
                        <div className="flex items-center justify-center">
                            <CheckCircle className="w-5 h-5 text-green-600 mr-2" />
                            <span className="text-green-800 font-medium">Pembayaran Berhasil</span>
                        </div>
                    </div>

                    <div className="p-8">
                        <h2 className="text-xl font-bold mb-6 flex items-center">
                            <FileText className="w-6 h-6 mr-2 text-white" />
                            <span className="text-white">Detail Pembayaran</span>
                        </h2>

                        <div className="grid md:grid-cols-2 gap-6 mb-8">
                            <div className="space-y-4">
                                <div className="flex items-start">
                                    <User className="w-5 h-5 text-white mr-3 mt-0.5" />
                                    <div>
                                        <p className="text-sm text-white">Pembeli</p>
                                        <p className="font-semibold text-white">{order.user_name}</p>
                                    </div>
                                </div>

                                <div className="flex items-start">
                                    <Mail className="w-5 h-5 text-white mr-3 mt-0.5" />
                                    <div>
                                        <p className="text-sm text-white">Email</p>
                                        <p className="font-semibold text-white">{order.email}</p>
                                    </div>
                                </div>

                                <div className="flex items-start">
                                    <Calendar className="w-5 h-5 text-white mr-3 mt-0.5" />
                                    <div>
                                        <p className="text-sm text-white">Tanggal</p>
                                        <p className="font-semibold text-white">{formatDate(order.created_at)}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="flex items-start">
                                    <CreditCard className="w-5 h-5 text-white mr-3 mt-0.5" />
                                    <div>
                                        <p className="text-sm text-white">Metode Pembayaran</p>
                                        <p className="font-semibold uppercase text-white">{order.payment_method}</p>
                                    </div>
                                </div>

                                <div className="flex items-start">
                                    <Package className="w-5 h-5 text-white mr-3 mt-0.5" />
                                    <div>
                                        <p className="text-sm text-white">Status</p>
                                        <span className="inline-block px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm font-medium">
                                            Lunas
                                        </span>
                                    </div>
                                </div>

                                {paidAt && (
                                    <div className="flex items-start">
                                        <CheckCircle className="w-5 h-5 text-white mr-3 mt-0.5" />
                                        <div>
                                            <p className="text-sm text-white">Waktu Pembayaran</p>
                                            <p className="font-semibold text-white">{formatDate(paidAt)}</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <h2 className="text-xl font-bold mb-6 flex items-center">
                            <Package className="w-6 h-6 mr-2 text-white" />
                            <span className="text-white">Detail Pembelian</span>
                        </h2>

                        <div className="overflow-x-auto mb-8">
                            <table className="w-full">
                                <thead>
                                    <tr className="border-b border-slate-200">
                                        <th className="text-left py-3 px-4 text-sm font-semibold text-white">#</th>
                                        <th className="text-left py-3 px-4 text-sm font-semibold text-white">Nama Produk</th>
                                        <th className="text-center py-3 px-4 text-sm font-semibold text-white">Jumlah</th>
                                        <th className="text-right py-3 px-4 text-sm font-semibold text-white">Harga</th>
                                        <th className="text-right py-3 px-4 text-sm font-semibold text-white">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {order.items.map((item, index) => (
                                        <tr key={item.id} className="border-b border-slate-100">
                                            <td className="py-4 px-4 text-white">{index + 1}</td>
                                            <td className="py-4 px-4">
                                                <div>
                                                    <p className="font-semibold text-white">{item.product_name}</p>
                                                    {item.variant_name && <p className="text-sm text-white">{item.variant_name}</p>}
                                                </div>
                                            </td>
                                            <td className="py-4 px-4 text-center text-white">{item.quantity}</td>
                                            <td className="py-4 px-4 text-right text-white">{formatPrice(item.price)}</td>
                                            <td className="py-4 px-4 text-right font-semibold text-white">{formatPrice(item.total)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="border-t-2 border-slate-600">
                                    <tr>
                                        <td colSpan={4} className="py-3 px-4 text-right text-white">Subtotal</td>
                                        <td className="py-3 px-4 text-right font-semibold text-white">{formatPrice(order.total_amount)}</td>
                                    </tr>
                                    {customerFee > 0 && (
                                        <tr>
                                            <td colSpan={4} className="py-2 px-4 text-right text-white">Biaya Admin</td>
                                            <td className="py-2 px-4 text-right font-semibold text-white">{formatPrice(customerFee)}</td>
                                        </tr>
                                    )}
                                    <tr className="bg-blue-600/20">
                                        <td colSpan={4} className="py-4 px-4 text-right text-lg font-bold text-white">Total Dibayar</td>
                                        <td className="py-4 px-4 text-right text-xl font-bold text-blue-400">{formatPrice(totalWithFee)}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>

                        {order.digital_accounts && order.digital_accounts.length > 0 && (
                            <div className="mb-8">
                                <h2 className="text-xl font-bold mb-6 flex items-center">
                                    <Lock className="w-6 h-6 mr-2 text-white" />
                                    <span className="text-white">Produk Digital</span>
                                </h2>

                                <div className="space-y-6">
                                    {order.digital_accounts.map((digitalProduct, productIndex) => {
                                        const pageKey = `product-${productIndex}`
                                        const currentPage = accountPages[pageKey] || 1
                                        const totalAccounts = digitalProduct.accounts.length
                                        const totalPages = Math.ceil(totalAccounts / ACCOUNTS_PER_PAGE)
                                        const startIndex = (currentPage - 1) * ACCOUNTS_PER_PAGE
                                        const endIndex = startIndex + ACCOUNTS_PER_PAGE
                                        const paginatedAccounts = digitalProduct.accounts.slice(startIndex, endIndex)

                                        return (
                                            <div key={pageKey} className="border border-slate-600 rounded-lg overflow-hidden">
                                                <div className="bg-slate-700 px-6 py-3 border-b border-slate-600">
                                                    <h3 className="font-semibold text-lg text-white">
                                                        {digitalProduct.product_name}
                                                        {digitalProduct.variant_name && (
                                                            <span className="text-slate-400 text-base ml-2">({digitalProduct.variant_name})</span>
                                                        )}
                                                    </h3>
                                                </div>

                                                <div className="p-6">
                                                    <div className="overflow-x-auto">
                                                        <table className="w-full">
                                                            <thead>
                                                                <tr className="border-b border-slate-600">
                                                                    <th className="text-left py-2 px-3 text-sm font-semibold text-white">#</th>
                                                                    <th className="text-left py-2 px-3 text-sm font-semibold text-white">Email / Username</th>
                                                                    <th className="text-left py-2 px-3 text-sm font-semibold text-white">Password</th>
                                                                    <th className="text-left py-2 px-3 text-sm font-semibold text-white">Catatan</th>
                                                                    <th className="text-center py-2 px-3 text-sm font-semibold text-white no-print">Copy</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {paginatedAccounts.map((account, idx) => {
                                                                    const accountIndex = startIndex + idx
                                                                    const copyKey = `copy-${productIndex}-${accountIndex}`
                                                                    const passwordKey = `pass-${productIndex}-${accountIndex}`
                                                                    const isPasswordVisible = Boolean(showPasswords[passwordKey])

                                                                    const copyAccountInfo = async () => {
                                                                        const text = `${account.email}:${account.password}`
                                                                        await copyToClipboard(text, copyKey)
                                                                        toast.success('Email & Password berhasil disalin!')
                                                                    }

                                                                    return (
                                                                        <tr key={copyKey} className="border-b border-slate-600">
                                                                            <td className="py-3 px-3 text-slate-400">{accountIndex + 1}</td>
                                                                            <td className="py-3 px-3">
                                                                                <code className="bg-slate-700 text-white px-2 py-1 rounded text-sm">{account.email}</code>
                                                                            </td>
                                                                            <td className="py-3 px-3">
                                                                                <div className="flex items-center gap-2">
                                                                                    <code className="bg-slate-700 text-white px-2 py-1 rounded text-sm flex-1">
                                                                                        {isPasswordVisible ? account.password : '••••••••'}
                                                                                    </code>
                                                                                    <button
                                                                                        onClick={() => togglePasswordVisibility(passwordKey)}
                                                                                        className="p-1.5 hover:bg-slate-600 rounded transition-colors no-print"
                                                                                        title={isPasswordVisible ? 'Sembunyikan' : 'Tampilkan'}
                                                                                    >
                                                                                        {isPasswordVisible ? (
                                                                                            <EyeOff className="w-4 h-4 text-slate-400" />
                                                                                        ) : (
                                                                                            <Eye className="w-4 h-4 text-slate-400" />
                                                                                        )}
                                                                                    </button>
                                                                                </div>
                                                                            </td>
                                                                            <td className="py-3 px-3">
                                                                                {account.notes ? (
                                                                                    <span className="text-sm text-slate-400">{account.notes}</span>
                                                                                ) : (
                                                                                    <span className="text-sm text-slate-500">-</span>
                                                                                )}
                                                                            </td>
                                                                            <td className="py-3 px-3">
                                                                                <button
                                                                                    onClick={copyAccountInfo}
                                                                                    className={`p-2 rounded transition-colors no-print ${copiedFields[copyKey]
                                                                                            ? 'bg-green-600 text-white'
                                                                                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                                                                                        }`}
                                                                                    title="Copy Email & Password"
                                                                                >
                                                                                    <Copy className="w-4 h-4" />
                                                                                </button>
                                                                            </td>
                                                                        </tr>
                                                                    )
                                                                })}
                                                            </tbody>
                                                        </table>

                                                        {digitalProduct.accounts.length > ACCOUNTS_PER_PAGE && (
                                                            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-600 bg-slate-800">
                                                                <button
                                                                    onClick={() => {
                                                                        if (currentPage > 1) {
                                                                            setAccountPages((current) => ({ ...current, [pageKey]: currentPage - 1 }))
                                                                        }
                                                                    }}
                                                                    disabled={currentPage <= 1}
                                                                    className="px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded transition-colors"
                                                                >
                                                                    Sebelumnya
                                                                </button>
                                                                <span className="text-sm text-slate-400">
                                                                    Halaman {currentPage} dari {totalPages}
                                                                </span>
                                                                <button
                                                                    onClick={() => {
                                                                        if (currentPage < totalPages) {
                                                                            setAccountPages((current) => ({ ...current, [pageKey]: currentPage + 1 }))
                                                                        }
                                                                    }}
                                                                    disabled={currentPage >= totalPages}
                                                                    className="px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded transition-colors"
                                                                >
                                                                    Berikutnya
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>

                                <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                                    <p className="text-yellow-800 text-sm">
                                        <strong>Penting:</strong> Simpan informasi akun ini dengan aman. Kami tidak bertanggung jawab atas
                                        kehilangan akses akun setelah pembelian.
                                    </p>
                                </div>
                            </div>
                        )}

                        <div className="border-t border-slate-200 pt-6 mt-8">
                            <p className="text-slate-500 text-sm text-center">
                                Terima kasih atas pembelian Anda! Jika ada pertanyaan, silakan hubungi support kami.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </StorefrontLayout>
    )
}
