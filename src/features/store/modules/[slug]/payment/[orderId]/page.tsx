'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Clock, AlertCircle, CheckCircle, X } from 'lucide-react';
import StorefrontLayout from '@/components/storefront/StorefrontLayout';
import { useStore } from '@/contexts/store';
import { checkPaymentStatus, getOrder, createPayment, cancelOrder } from '@/features/store/api/storefrontApi';
import { type OrderData, type PaymentData } from '@/features/store/api/storefrontApi';

type PaymentStatus = 'pending' | 'paid' | 'expired' | 'failed';

type Params = {
    slug: string;
    orderId: string;
};

const POLLING_INTERVAL_MS = 60000;
const SUCCESS_REDIRECT_DELAY_MS = 1500;
const DB_SYNC_DELAY_MS = 1000;

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function readMetadataString(metadata: Record<string, unknown> | null | undefined, key: string): string | null {
    if (!metadata) {
        return null;
    }

    const value = metadata[key];
    return typeof value === 'string' && value.length > 0 ? value : null;
}

function readMetadataNumber(metadata: Record<string, unknown> | null | undefined, key: string): number | null {
    if (!metadata) {
        return null;
    }

    const value = metadata[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function extractPaymentFromOrder(order: OrderData): PaymentData | null {
    const qrUrl = readMetadataString(order.metadata, 'qr_url');
    const expiredAt = readMetadataString(order.metadata, 'expired_at');

    if (!qrUrl || !expiredAt) {
        return null;
    }

    return {
        trx_id: readMetadataString(order.metadata, 'payment_trx_id') ?? '',
        ref_id: readMetadataString(order.metadata, 'payment_ref_id') ?? '',
        qr_url: qrUrl,
        checkout_url: readMetadataString(order.metadata, 'checkout_url') ?? '',
        amount: order.total_amount,
        customer_fee: readMetadataNumber(order.metadata, 'customer_fee') ?? 0,
        total_amount: readMetadataNumber(order.metadata, 'total_with_fee') ?? order.total_amount,
        expired_at: expiredAt,
        payment_method: readMetadataString(order.metadata, 'payment_method') ?? 'QRIS2'
    };
}

function getRemainingSeconds(expiredAt: string): number {
    const expiresAt = new Date(expiredAt).getTime();
    if (!Number.isFinite(expiresAt)) {
        return 0;
    }

    return Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
}

function formatTime(seconds: number): string {
    if (seconds <= 0) {
        return '0:00';
    }

    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
        return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatPrice(price: number): string {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(price);
}

export default function PaymentPage({ params }: { params: Promise<Params> }) {
    const resolvedParams = use(params);
    const router = useRouter();
    const { storeData } = useStore();

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [_order, setOrder] = useState<OrderData | null>(null);
    const [payment, setPayment] = useState<PaymentData | null>(null);
    const [countdown, setCountdown] = useState(0);
    const [cancelling, setCancelling] = useState(false);
    const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending');

    const redirectToSuccess = useCallback(() => {
        router.push(`/store/${resolvedParams.slug}/payment/${resolvedParams.orderId}/success`);
    }, [resolvedParams.orderId, resolvedParams.slug, router]);

    const fetchPaymentData = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);

            const orderResult = await getOrder(resolvedParams.orderId);
            const existingOrder = orderResult.order;

            if (!orderResult.success || !existingOrder) {
                throw new Error('Order tidak ditemukan');
            }

            if (['paid', 'confirmed', 'completed'].includes(existingOrder.payment_status)) {
                setPaymentStatus('paid');
                redirectToSuccess();
                return;
            }

            let paymentData = extractPaymentFromOrder(existingOrder);

            if (!paymentData) {
                const paymentResult = await createPayment(resolvedParams.orderId);
                if (!paymentResult.success || !paymentResult.payment) {
                    throw new Error('Gagal membuat pembayaran');
                }

                paymentData = paymentResult.payment;

                await sleep(DB_SYNC_DELAY_MS);

                try {
                    const refetchResult = await getOrder(resolvedParams.orderId);
                    if (refetchResult.success && refetchResult.order) {
                        const fromRefetch = extractPaymentFromOrder(refetchResult.order);
                        if (fromRefetch) {
                            paymentData = fromRefetch;
                        }
                    }
                } catch {
                    paymentData = paymentResult.payment;
                }
            }

            setOrder(existingOrder);
            setPayment(paymentData);

            const initialSeconds = getRemainingSeconds(paymentData.expired_at);
            setCountdown(initialSeconds);
            setPaymentStatus(initialSeconds > 0 ? 'pending' : 'expired');
        } catch (err) {
            setPayment(null);
            setOrder(null);
            setPaymentStatus('failed');
            setError((err instanceof Error ? err.message : String(err)) || 'Terjadi kesalahan');
        } finally {
            setLoading(false);
        }
    }, [redirectToSuccess, resolvedParams.orderId]);

    useEffect(() => {
        fetchPaymentData();
    }, [fetchPaymentData]);

    useEffect(() => {
        if (!payment || paymentStatus !== 'pending') {
            return;
        }

        const tick = () => {
            const nextSeconds = getRemainingSeconds(payment.expired_at);
            setCountdown(nextSeconds);
            if (nextSeconds === 0) {
                setPaymentStatus('expired');
            }
        };

        tick();
        const timer = setInterval(tick, 1000);

        return () => clearInterval(timer);
    }, [payment, paymentStatus]);

    useEffect(() => {
        if (!payment || paymentStatus !== 'pending') {
            return;
        }

        const check = async () => {
            try {
                const result = await checkPaymentStatus(resolvedParams.orderId);

                if (result.status === 'paid') {
                    setPaymentStatus('paid');
                    setTimeout(() => {
                        redirectToSuccess();
                    }, SUCCESS_REDIRECT_DELAY_MS);
                    return;
                }

                if (result.status === 'expired') {
                    setPaymentStatus('expired');
                    return;
                }

                if (result.status === 'failed') {
                    setPaymentStatus('failed');
                }
            } catch {
                setError('Gagal memeriksa status pembayaran');
            }
        };

        check();
        const statusInterval = setInterval(check, POLLING_INTERVAL_MS);

        return () => clearInterval(statusInterval);
    }, [payment, paymentStatus, redirectToSuccess, resolvedParams.orderId]);

    const handleCancel = useCallback(async () => {
        if (!window.confirm('Apakah Anda yakin ingin membatalkan pesanan ini?')) {
            return;
        }

        setCancelling(true);

        try {
            const result = await cancelOrder(resolvedParams.orderId);
            if (!result.success) {
                throw new Error(result.error || 'Gagal membatalkan pesanan');
            }

            window.alert('Pesanan berhasil dibatalkan');
            router.push(`/store/${resolvedParams.slug}`);
        } catch (err) {
            window.alert((err instanceof Error ? err.message : String(err)) || 'Gagal membatalkan pesanan');
        } finally {
            setCancelling(false);
        }
    }, [resolvedParams.orderId, resolvedParams.slug, router]);

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <p className="text-slate-300">Memuat pembayaran...</p>
                </div>
            </div>
        );
    }

    if (error || !payment) {
        return (
            <StorefrontLayout
                slug={resolvedParams.slug}
                storeName={storeData?.store.name || 'Store'}
                storeUsername={storeData?.bot.username || ''}
                storeLogo={storeData?.store.logo_url || undefined}
                telegramLink={storeData?.bot.telegram_link}
            >
                <div className="flex items-center justify-center min-h-96 p-4">
                    <div className="max-w-md w-full bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8 text-center">
                        <AlertCircle className="w-16 h-16 text-red-400 mx-auto mb-4" />
                        <h2 className="text-2xl font-bold text-white mb-2">Gagal Memuat Pembayaran</h2>
                        <p className="text-slate-400 mb-6">{error || 'Terjadi kesalahan'}</p>
                        <Link href={`/store/${resolvedParams.slug}`} className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors">
                            Kembali ke Toko
                        </Link>
                    </div>
                </div>
            </StorefrontLayout>
        );
    }

    return (
        <StorefrontLayout
            slug={resolvedParams.slug}
            storeName={storeData?.store.name || 'Store'}
            storeUsername={storeData?.bot.username || ''}
            storeLogo={storeData?.store.logo_url || undefined}
            telegramLink={storeData?.bot.telegram_link}
        >
            <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-8">
                    <Link href={`/store/${resolvedParams.slug}`} className="inline-flex items-center space-x-2 text-slate-400 hover:text-white transition-colors mb-4">
                        <ArrowLeft className="w-5 h-5" />
                        <span>Kembali ke Toko</span>
                    </Link>

                    <h1 className="text-3xl font-bold text-white mb-2">Pembayaran QRIS</h1>
                    <p className="text-slate-400">Scan QR code untuk menyelesaikan pembayaran</p>
                </div>

                {paymentStatus === 'paid' && (
                    <div className="mb-6 p-6 rounded-lg border bg-green-500/10 border-green-500/50">
                        <div className="flex items-center space-x-3">
                            <CheckCircle className="w-8 h-8 text-green-400" />
                            <div>
                                <h3 className="text-xl font-bold text-green-400">Pembayaran Berhasil!</h3>
                                <p className="text-green-300 text-sm mt-1">Mengalihkan ke halaman sukses...</p>
                            </div>
                        </div>
                    </div>
                )}

                {paymentStatus === 'pending' && (
                    <div className={`mb-6 p-4 rounded-lg border ${countdown === 0 ? 'bg-red-500/10 border-red-500/50' : countdown < 300 ? 'bg-orange-500/10 border-orange-500/50' : 'bg-green-500/10 border-green-500/50'}`}>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                                <Clock className={countdown === 0 ? 'w-5 h-5 text-red-400' : countdown < 300 ? 'w-5 h-5 text-orange-400' : 'w-5 h-5 text-green-400'} />
                                <span className={countdown === 0 ? 'text-red-400 font-medium' : countdown < 300 ? 'text-orange-400 font-medium' : 'text-green-400 font-medium'}>{countdown === 0 ? 'Waktu Habis' : 'Sisa Waktu'}</span>
                            </div>
                            <span className={`text-2xl font-bold ${countdown === 0 ? 'text-red-400' : countdown < 300 ? 'text-orange-400' : 'text-green-400'}`}>{formatTime(countdown)}</span>
                        </div>
                        {countdown === 0 && <p className="text-red-400 text-sm mt-2">Waktu pembayaran habis. Silakan buat pesanan baru.</p>}
                        {countdown > 0 && countdown < 300 && <p className="text-orange-400 text-sm mt-2">Segera selesaikan pembayaran Anda.</p>}
                    </div>
                )}

                {paymentStatus === 'expired' && (
                    <div className="mb-6 rounded-lg border border-red-500/50 bg-red-500/10 p-4">
                        <p className="text-red-300">Pembayaran telah kedaluwarsa. Silakan buat pesanan baru.</p>
                    </div>
                )}

                {paymentStatus === 'failed' && (
                    <div className="mb-6 rounded-lg border border-red-500/50 bg-red-500/10 p-4">
                        <p className="text-red-300">Status pembayaran gagal. Coba ulangi atau hubungi admin toko.</p>
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
                        <h2 className="text-xl font-bold text-white mb-4">QR Code</h2>
                        <div className="bg-white rounded-lg p-6 min-h-[300px] flex items-center justify-center">
                            {payment.qr_url ? (
                                <Image src={payment.qr_url} alt="QR Code" width={400} height={400} className="w-full max-w-sm mx-auto h-auto" />
                            ) : (
                                <div className="text-center py-8">
                                    <div className="animate-pulse">
                                        <div className="w-48 h-48 bg-gray-200 rounded-lg mx-auto mb-4"></div>
                                        <p className="text-gray-600">Loading QR Code...</p>
                                        <p className="text-xs text-gray-500 mt-2">Mohon tunggu sebentar</p>
                                    </div>
                                </div>
                            )}
                        </div>
                        {payment.checkout_url && (
                            <div className="mt-4 text-center space-y-2">
                                <a href={payment.checkout_url} target="_blank" rel="noopener noreferrer" className="inline-block w-full px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium">
                                    Buka Halaman Pembayaran Sakurupiah
                                </a>
                                <p className="text-xs text-slate-500">Atau scan QR code di atas dengan aplikasi e-wallet Anda</p>
                            </div>
                        )}
                    </div>

                    <div className="space-y-6">
                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
                            <h2 className="text-xl font-bold text-white mb-4">Detail Pembayaran</h2>
                            <div className="space-y-3 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-slate-400">Jumlah</span>
                                    <span className="text-white font-medium">{formatPrice(payment.amount)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400">Biaya Admin</span>
                                    <span className="text-white font-medium">{formatPrice(payment.customer_fee)}</span>
                                </div>
                                <div className="flex justify-between pt-3 border-t border-slate-700">
                                    <span className="text-white font-semibold">Total Bayar</span>
                                    <span className="text-blue-400 font-bold text-lg">{formatPrice(payment.total_amount)}</span>
                                </div>
                                <div className="flex justify-between pt-2">
                                    <span className="text-slate-400 text-xs">Metode</span>
                                    <span className="text-slate-300 text-xs font-medium">{payment.payment_method}</span>
                                </div>
                            </div>
                        </div>

                        <div className="bg-blue-500/10 border border-blue-500/50 rounded-lg p-6">
                            <h3 className="font-semibold text-blue-400 mb-3">Cara Pembayaran:</h3>
                            <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside">
                                <li>Buka aplikasi e-wallet atau mobile banking Anda</li>
                                <li>Pilih menu Scan QR atau QRIS</li>
                                <li>Scan QR Code di samping</li>
                                <li>Periksa detail pembayaran dan konfirmasi</li>
                                <li>Pembayaran akan otomatis terverifikasi</li>
                            </ol>
                        </div>

                        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
                            <div className="text-center">
                                <div className="animate-pulse flex items-center justify-center space-x-2 text-slate-400 mb-2">
                                    <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"></div>
                                    <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                                    <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                                </div>
                                <p className="text-slate-400">Menunggu pembayaran...</p>
                                <p className="text-xs text-slate-500 mt-2">Halaman akan otomatis refresh setelah pembayaran berhasil</p>
                            </div>
                        </div>

                        <button
                            onClick={handleCancel}
                            disabled={cancelling}
                            className="w-full px-6 py-3 bg-red-600/20 hover:bg-red-600/30 border border-red-500/50 text-red-400 rounded-lg transition-colors font-medium flex items-center justify-center space-x-2 disabled:opacity-50"
                        >
                            <X className="w-5 h-5" />
                            <span>{cancelling ? 'Membatalkan...' : 'Batalkan Pesanan'}</span>
                        </button>
                    </div>
                </div>
            </div>
        </StorefrontLayout>
    );
}
