'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { ArrowLeft, CheckCircle2, Clock, Loader2, RefreshCw, XCircle, type LucideIcon } from 'lucide-react'
import { useCountdownTimer } from '../hooks/useCountdownTimer'
import { OrderData } from '../types'

interface CheckoutContentProps {
    order: OrderData
    isRefreshing: boolean
    onRefresh: () => void
}

interface FullScreenCardProps {
    children: React.ReactNode
}

interface CheckoutStateLayoutProps {
    icon: LucideIcon
    iconClassName: string
    title: string
    description: string
    actionLabel?: string
    onAction?: () => void
    invoice?: string
    invoiceTone?: 'success' | 'danger'
}

const COLOR_BG = 'bg-[#0B1120]'
const CARD_BASE = 'bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center'

const currencyFormatter = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
})

const formatCurrency = (amount: number): string => {
    return currencyFormatter.format(amount)
}

const goToStore = (router: ReturnType<typeof useRouter>, slug: string): void => {
    router.push(`/store/${slug}`)
}

const FullScreenCard = ({ children }: FullScreenCardProps) => {
    return (
        <div className={`min-h-screen ${COLOR_BG} flex items-center justify-center p-4`}>
            <div className={CARD_BASE}>{children}</div>
        </div>
    )
}

const InvoiceBox = ({ invoice, tone }: { invoice: string; tone: 'success' | 'danger' }) => {
    const className =
        tone === 'success'
            ? 'bg-green-500/10 border border-green-500/30 rounded-lg p-4 mb-6'
            : 'bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6'

    return (
        <div className={className}>
            <p className="text-sm text-gray-400 mb-1">Transaction ID</p>
            <p className="font-mono text-sm text-white break-all">{invoice}</p>
        </div>
    )
}

const CheckoutStateLayout = ({
    icon: Icon,
    iconClassName,
    title,
    description,
    actionLabel,
    onAction,
    invoice,
    invoiceTone,
}: CheckoutStateLayoutProps) => {
    return (
        <FullScreenCard>
            <Icon className={iconClassName} />
            <h1 className="text-2xl font-bold text-white mb-2">{title}</h1>
            <p className="text-gray-400 mb-6">{description}</p>
            {invoice && invoiceTone && <InvoiceBox invoice={invoice} tone={invoiceTone} />}
            {actionLabel && onAction && (
                <button
                    onClick={onAction}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                    <ArrowLeft className="w-5 h-5" />
                    {actionLabel}
                </button>
            )}
        </FullScreenCard>
    )
}

const QrisIcon = () => {
    return (
        <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
            />
        </svg>
    )
}

export function CheckoutLoading() {
    return (
        <div className={`min-h-screen ${COLOR_BG} flex items-center justify-center`}>
            <div className="text-center">
                <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
                <p className="text-gray-400">Loading checkout...</p>
            </div>
        </div>
    )
}

export function CheckoutError({ error }: { error: string | null }) {
    const router = useRouter()

    return (
        <CheckoutStateLayout
            icon={XCircle}
            iconClassName="w-16 h-16 text-red-500 mx-auto mb-4"
            title="Order Not Found"
            description={error || 'The order you are looking for does not exist.'}
            actionLabel="Back to Home"
            onAction={() => router.push('/')}
        />
    )
}

export function CheckoutSuccess({ order }: { order: OrderData }) {
    return (
        <FullScreenCard>
            <CheckCircle2 className="w-20 h-20 text-green-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-white mb-2">Payment Successful!</h1>
            <p className="text-gray-400 mb-6">Your payment has been confirmed. Redirecting you to the store...</p>
            <InvoiceBox invoice={order.payment.invoice} tone="success" />
            <Loader2 className="w-6 h-6 animate-spin text-green-500 mx-auto" />
        </FullScreenCard>
    )
}

export function CheckoutCancelled({ order }: { order: OrderData }) {
    const router = useRouter()

    return (
        <CheckoutStateLayout
            icon={XCircle}
            iconClassName="w-16 h-16 text-red-500 mx-auto mb-4"
            title="Payment Cancelled"
            description="This payment has been cancelled. Please create a new order if you wish to continue."
            actionLabel="Back to Store"
            onAction={() => goToStore(router, order.store.slug)}
            invoice={order.payment.invoice}
            invoiceTone="danger"
        />
    )
}

export function CheckoutExpired({ order }: { order: OrderData }) {
    const router = useRouter()

    return (
        <CheckoutStateLayout
            icon={Clock}
            iconClassName="w-16 h-16 text-orange-500 mx-auto mb-4"
            title="Payment Expired"
            description="This payment link has expired. Please create a new order."
            actionLabel="Back to Store"
            onAction={() => goToStore(router, order.store.slug)}
        />
    )
}

export function CheckoutContent({ order, isRefreshing, onRefresh }: CheckoutContentProps) {
    const router = useRouter()
    const { formattedTime } = useCountdownTimer(order.payment.expires_at)

    return (
        <div className={`min-h-screen ${COLOR_BG} py-8 px-4`}>
            <div className="max-w-md mx-auto">
                <div className="bg-[#1a2332] border border-gray-800 rounded-t-2xl shadow-xl p-6 text-center">
                    {order.store.logo_url && (
                        <Image
                            src={order.store.logo_url}
                            alt={order.store.name}
                            width={64}
                            height={64}
                            className="w-16 h-16 rounded-full mx-auto mb-3"
                        />
                    )}
                    <h1 className="text-xl font-bold text-white flex items-center justify-center gap-2">
                        {order.store.name}
                        <svg viewBox="0 0 24 24" className="w-5 h-5 text-blue-500 fill-current">
                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                        </svg>
                    </h1>
                </div>

                <div className="bg-[#1a2332] border-x border-gray-800 shadow-xl p-6">
                    <div className="mb-6">
                        <p className="text-sm text-gray-400 mb-1">Total Pembayaran</p>
                        <p className="text-3xl font-bold text-white">{formatCurrency(order.total_with_fee)}</p>
                    </div>

                    <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-4 mb-6">
                        <p className="text-sm text-gray-400 mb-2">ID Transaksi</p>
                        <p className="font-mono text-sm text-white break-all mb-3">{order.payment.invoice}</p>
                    </div>

                    <div className="mb-6">
                        <p className="text-sm text-gray-400 mb-2">Metode Pembayaran</p>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-blue-500 rounded-lg flex items-center justify-center">
                                <QrisIcon />
                            </div>
                            <span className="font-semibold text-white">QRIS</span>
                        </div>
                    </div>

                    {order.payment.qr_link && (
                        <div className="bg-white border-2 border-gray-700 rounded-xl p-6 mb-6">
                            <Image src={order.payment.qr_link} alt="QRIS Code" width={300} height={300} className="w-full h-auto" priority />
                        </div>
                    )}

                    <div className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-4 mb-6 text-center">
                        <div className="flex items-center justify-center gap-2 text-orange-400">
                            <Clock className="w-5 h-5" />
                            <span className="font-semibold">Waktu tersisa: {formattedTime}</span>
                        </div>
                    </div>

                    <button
                        onClick={onRefresh}
                        disabled={isRefreshing}
                        className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mb-4"
                    >
                        {isRefreshing ? (
                            <>
                                <Loader2 className="w-5 h-5 animate-spin" />
                                Checking payment...
                            </>
                        ) : (
                            <>
                                <RefreshCw className="w-5 h-5" />
                                Refresh Status
                            </>
                        )}
                    </button>

                    <div className="text-center text-sm text-gray-400">
                        <p className="mb-2">Scan QR code dengan aplikasi mobile banking atau e-wallet Anda</p>
                        <p className="text-xs text-gray-500">Halaman ini akan otomatis terupdate setelah pembayaran berhasil</p>
                    </div>
                </div>

                <div className="bg-[#1a2332] border border-gray-800 rounded-b-2xl shadow-xl p-4 text-center">
                    <p className="text-xs text-gray-500">
                        Powered by <span className="font-semibold text-gray-400">Runcubesapps</span>
                    </p>
                </div>

                <div className="mt-6 text-center">
                    <button
                        onClick={() => goToStore(router, order.store.slug)}
                        className="inline-flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Kembali ke Toko
                    </button>
                </div>
            </div>
        </div>
    )
}
