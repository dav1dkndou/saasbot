'use client'

import { useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    Copy,
    Crown,
    Loader2,
    QrCode,
    RefreshCw,
    XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { useCheckPaymentSekalipay } from '../hooks/useCheckPaymentSekalipay'
import { useSubscriptionInvoice } from '../hooks/useSubscriptionInvoice'

interface SubscriptionInvoiceContentProps {
    invoiceId: string
}

const SUCCESS_STATUSES = new Set(['paid', 'completed', 'success'])
const INITIAL_REDIRECT_COUNTDOWN = 3
const COPY_FEEDBACK_DURATION = 2000

const isPaymentSuccessful = (status?: string) =>
    SUCCESS_STATUSES.has(status?.toLowerCase() || '')

const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
    }).format(amount)

const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function SubscriptionInvoiceContent({ invoiceId }: SubscriptionInvoiceContentProps) {
    const router = useRouter()
    const { data, isLoading, error, refetch } = useSubscriptionInvoice(invoiceId)
    const checkPaymentMutation = useCheckPaymentSekalipay()

    const invoice = data?.invoice
    const paymentSuccess = isPaymentSuccessful(invoice?.payment_status)

    const [timeLeft, setTimeLeft] = useState(0)
    const [copied, setCopied] = useState(false)
    const [redirectCountdown, setRedirectCountdown] = useState(INITIAL_REDIRECT_COUNTDOWN)

    useEffect(() => {
        if (!invoice?.payment.expires_at) {
            return
        }

        const expiresAt = new Date(invoice.payment.expires_at).getTime()
        const diff = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000))
        setTimeLeft(diff)
    }, [invoice?.payment.expires_at])

    useEffect(() => {
        if (!paymentSuccess || !invoice) {
            return
        }

        toast.success('Berhasil Upgrade!', {
            description: `Plan ${invoice.plan_name} Anda sudah aktif`,
            duration: 3000,
        })
        setRedirectCountdown(INITIAL_REDIRECT_COUNTDOWN)
    }, [invoice, paymentSuccess])

    useEffect(() => {
        if (timeLeft <= 0) {
            return
        }

        const timer = setInterval(() => {
            setTimeLeft((prev) => Math.max(0, prev - 1))
        }, 1000)

        return () => clearInterval(timer)
    }, [timeLeft])

    useEffect(() => {
        if (!paymentSuccess || redirectCountdown <= 0) {
            return
        }

        const timer = setInterval(() => {
            setRedirectCountdown((prev) => {
                if (prev <= 1) {
                    window.location.href = '/dashboard'
                    return 0
                }

                return prev - 1
            })
        }, 1000)

        return () => clearInterval(timer)
    }, [paymentSuccess, redirectCountdown])

    const copyInvoice = async () => {
        if (!invoice?.invoice) {
            return
        }

        try {
            await navigator.clipboard.writeText(invoice.invoice)
            setCopied(true)
            toast.success('Invoice number copied!')
            setTimeout(() => setCopied(false), COPY_FEEDBACK_DURATION)
        } catch {
            toast.error('Failed to copy invoice number')
        }
    }

    const manualCheckPayment = () => {
        checkPaymentMutation.mutate(
            {
                invoice: invoiceId,
                userId: invoice?.user_id,
                transactionId: invoice?.id,
            },
            {
                onSuccess: async (result) => {
                    if (result.subscription_activated) {
                        await refetch()
                    }
                },
            }
        )
    }

    const goDashboard = () => {
        router.push('/dashboard')
    }

    const appName = useMemo(
        () => process.env.NEXT_PUBLIC_APP_NAME || 'RunCubesApps',
        []
    )

    if (isLoading) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
                <div className="text-center">
                    <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
                    <p className="text-gray-400">Loading invoice...</p>
                </div>
            </div>
        )
    }

    if (error || !invoice) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
                <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                    <h1 className="text-2xl font-bold text-white mb-2">Invoice Not Found</h1>
                    <p className="text-gray-400 mb-6">
                        {error?.message || 'The invoice you are looking for does not exist.'}
                    </p>
                    <button
                        onClick={goDashboard}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        <ArrowLeft className="w-5 h-5" />
                        Back to Dashboard
                    </button>
                </div>
            </div>
        )
    }

    if (paymentSuccess) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
                <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <div className="mb-6">
                        <div className="w-20 h-20 mx-auto mb-4 bg-green-500/20 rounded-full flex items-center justify-center">
                            <CheckCircle2 className="w-12 h-12 text-green-500" />
                        </div>
                        <h1 className="text-3xl font-bold text-white mb-2">Pembayaran Berhasil!</h1>
                        <p className="text-gray-400">Plan {invoice.plan_name} Anda sudah aktif</p>
                    </div>

                    <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-4 mb-6">
                        <div className="flex items-center justify-center gap-2 mb-3">
                            <div className="px-3 py-1 bg-green-500/20 border border-green-500/30 rounded-lg">
                                <div className="flex items-center gap-2">
                                    <Check className="w-4 h-4 text-green-400" />
                                    <span className="text-sm font-semibold text-green-400">PAID</span>
                                </div>
                            </div>
                        </div>
                        <p className="text-sm text-gray-400 mb-1">Invoice Number</p>
                        <p className="font-mono text-sm text-white break-all mb-3">{invoice.invoice}</p>
                        <p className="text-sm text-gray-400 mb-1">Total Paid</p>
                        <p className="text-2xl font-bold text-green-400">{formatCurrency(invoice.total_with_fee)}</p>
                    </div>

                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 mb-6">
                        <div className="flex items-center justify-center gap-2">
                            <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                            <span className="text-blue-400">Redirect ke dashboard dalam {redirectCountdown} detik...</span>
                        </div>
                    </div>

                    <p className="text-xs text-gray-500">Powered by Runcubesapps</p>
                </div>
            </div>
        )
    }

    if (invoice.is_expired || timeLeft === 0) {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
                <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <Clock className="w-16 h-16 text-orange-500 mx-auto mb-4" />
                    <h1 className="text-2xl font-bold text-white mb-2">Invoice Expired</h1>
                    <p className="text-gray-400 mb-6">
                        This payment link has expired. Please create a new subscription.
                    </p>
                    <button
                        onClick={goDashboard}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        <ArrowLeft className="w-5 h-5" />
                        Back to Dashboard
                    </button>
                </div>
            </div>
        )
    }

    if (invoice.payment_status === 'failed') {
        return (
            <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
                <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                    <h1 className="text-2xl font-bold text-white mb-2">Payment Failed</h1>
                    <p className="text-gray-400 mb-6">
                        This payment has failed. Please try again or contact support.
                    </p>
                    <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6">
                        <p className="text-sm text-gray-400 mb-1">Invoice Number</p>
                        <p className="font-mono text-sm text-white break-all">{invoice.invoice}</p>
                    </div>
                    <button
                        onClick={goDashboard}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        <ArrowLeft className="w-5 h-5" />
                        Back to Dashboard
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-[#0B1120] py-8 px-4">
            <div className="max-w-md mx-auto">
                <div className="bg-blue-600 rounded-t-2xl shadow-xl p-6">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
                            <Crown className="w-6 h-6 text-white" />
                        </div>
                        <div className="flex-1">
                            <h1 className="text-xl font-bold text-white">{invoice.plan_name}</h1>
                            <p className="text-sm text-blue-100">Monthly Subscription</p>
                        </div>
                    </div>
                </div>

                <div className="bg-[#1a2332] border-x border-gray-800 shadow-xl p-6">
                    <div className="mb-6">
                        <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 flex items-center justify-between">
                            <p className="text-sm text-blue-400">
                                Invoice: <span className="font-mono">{invoice.invoice}</span>
                            </p>
                            <button
                                onClick={() => {
                                    void copyInvoice()
                                }}
                                className="p-1.5 hover:bg-blue-500/20 rounded transition-colors"
                            >
                                {copied ? (
                                    <Check className="w-4 h-4 text-green-400" />
                                ) : (
                                    <Copy className="w-4 h-4 text-blue-400" />
                                )}
                            </button>
                        </div>
                    </div>

                    {invoice.payment.qr_link ? (
                        <div className="bg-white border-2 border-gray-700 rounded-xl p-6 mb-6">
                            <Image
                                src={invoice.payment.qr_link}
                                alt="QRIS Code"
                                width={300}
                                height={300}
                                className="w-full h-auto"
                                priority
                            />
                        </div>
                    ) : (
                        <div className="bg-gray-800/50 border-2 border-gray-700 rounded-xl p-8 mb-6 text-center">
                            <QrCode className="w-16 h-16 text-gray-400 mx-auto mb-2" />
                            <p className="text-white/60 text-sm">QR Code sedang dimuat...</p>
                            <p className="text-white/40 text-xs">Mohon tunggu sebentar</p>
                        </div>
                    )}

                    <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-4 mb-6">
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">Harga Plan:</span>
                                <span className="text-white">{formatCurrency(invoice.total_amount)}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">Biaya Admin:</span>
                                <span className="text-white">{formatCurrency(invoice.customer_fee)}</span>
                            </div>
                            <div className="border-t border-gray-700 pt-2 mt-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-white font-semibold">Total Bayar:</span>
                                    <span className="text-blue-400 font-bold text-lg">
                                        {formatCurrency(invoice.total_with_fee)}
                                    </span>
                                </div>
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
                        onClick={manualCheckPayment}
                        disabled={checkPaymentMutation.isPending}
                        className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mb-4"
                    >
                        {checkPaymentMutation.isPending ? (
                            <>
                                <Loader2 className="w-5 h-5 animate-spin" />
                                Checking payment...
                            </>
                        ) : (
                            <>
                                <RefreshCw className="w-5 h-5" />
                                Check Payment Status
                            </>
                        )}
                    </button>

                    <div className="text-center text-sm text-gray-400">
                        <p className="mb-2">Scan QR code dengan aplikasi mobile banking Anda</p>
                        <p className="text-xs text-gray-500">
                            Halaman akan otomatis terupdate setelah pembayaran berhasil
                        </p>
                    </div>
                </div>

                <div className="bg-[#1a2332] border border-gray-800 rounded-b-2xl shadow-xl p-4 text-center">
                    <p className="text-xs text-gray-500">
                        Powered by <span className="font-semibold text-gray-400">{appName}</span>
                    </p>
                </div>

                <div className="mt-6 text-center">
                    <button
                        onClick={goDashboard}
                        className="inline-flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Kembali ke Dashboard
                    </button>
                </div>
            </div>
        </div>
    )
}
