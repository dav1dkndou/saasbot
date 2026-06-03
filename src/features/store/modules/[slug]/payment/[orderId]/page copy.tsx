'use client';

import { logger } from '@/lib/logger';
import { use, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Clock, AlertCircle, CheckCircle, X } from 'lucide-react';
import StorefrontLayout from '@/components/storefront/StorefrontLayout';
import { useStore } from '@/contexts/store';
import { checkPaymentStatus, getOrder, createPayment, cancelOrder } from '@/features/store/api/storefrontApi';
import { PaymentData, OrderData } from '@/features/store/api/storefrontApi';

export default function PaymentPage({ params }: { params: Promise<{ slug: string; orderId: string }> }) {
  const resolvedParams = use(params);
  // ... state ...
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [_order, setOrder] = useState<OrderData | null>(null);
  const [payment, setPayment] = useState<PaymentData | null>(null);
  const [countdown, _setCountdown] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'paid' | 'expired'>('pending');

  const { storeData } = useStore();

  useEffect(() => {
    if (!payment || paymentStatus !== 'pending') {
      logger.dev(' [Payment] Skipping payment check:', { hasPayment: !!payment, paymentStatus });
      return;
    }

    logger.dev('[Payment] Setting up payment status polling');

    const doCheck = async () => {
      try {
        logger.dev('[Payment] Checking payment status...');
        const result = await checkPaymentStatus(resolvedParams.orderId);
        logger.dev('[Payment] Check payment result:', result);

        if (result.status === 'paid') {
          logger.dev('[Payment] Payment successful! Redirecting...');
          setPaymentStatus('paid');

          setTimeout(() => {
            logger.dev('[Payment] Redirecting to success page...');
            router.push(`/store/${resolvedParams.slug}/payment/${resolvedParams.orderId}/success`);
          }, 1500);
        } else if (result.status === 'expired') {
          logger.dev('[Payment] Payment expired');
          setPaymentStatus('expired');
        } else {
          logger.dev('[Payment] Payment still pending, status:', result.status);
        }
      } catch (err) {
        console.error(' [Payment] Check payment status error:', err);
      }
    };

    // Check immediately on mount
    logger.dev('[Payment] Starting initial payment check');
    doCheck();

    // Then check every 60 seconds (1 minute)
    const statusInterval = setInterval(() => {
      logger.dev(' [Payment] Running scheduled payment check (60s interval)');
      doCheck();
    }, 60000);

    return () => {
      logger.dev('[Payment] Cleaning up payment polling');
      clearInterval(statusInterval);
    };
  }, [payment, paymentStatus, resolvedParams.orderId, resolvedParams.slug, router]);

  // ... useEffect for countdown ...

  const _fetchPaymentData = useCallback(async () => {
    logger.dev('[Payment Page] fetchPaymentData called');
    try {
      setLoading(true);
      setError(null);
      logger.dev('[Payment Page] Starting payment data fetch');

      // Fetch order data from API
      logger.dev('[Payment Page] Fetching order from API:', resolvedParams.orderId);

      const orderResult = await getOrder(resolvedParams.orderId);

      if (!orderResult.success) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        console.error(' [Payment Page] Failed to fetch order:', (orderResult as any).error);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        throw new Error((orderResult as any).error || 'Order not found');
      }

      const existingOrder = orderResult.order;
      logger.dev('[Payment Page] Existing order:', existingOrder);
      logger.dev('[Payment Page] Existing order metadata:', existingOrder?.metadata);
      logger.dev('[Payment Page] Payment status:', existingOrder?.payment_status);

      if (!existingOrder) {
        console.error(' [Payment Page] Order not found in database! Order ID:', resolvedParams.orderId);
        throw new Error('Order not found');
      }

      // If order is already paid, redirect to success page
      if (existingOrder.payment_status === 'paid' || existingOrder.payment_status === 'confirmed' || existingOrder.payment_status === 'completed') {
        logger.dev('[Payment Page] Order already paid! Redirecting to success page...');
        router.push(`/store/${resolvedParams.slug}/payment/${resolvedParams.orderId}/success`);
        return;
      }

      let paymentData = null;

      // If payment already exists in metadata, use it
      if (existingOrder?.metadata?.qr_url && existingOrder?.metadata?.expired_at) {
        logger.dev('[Payment Page] Using existing payment from order metadata');
        paymentData = {
          trx_id: existingOrder.metadata.payment_trx_id,
          ref_id: existingOrder.metadata.payment_ref_id,
          qr_url: existingOrder.metadata.qr_url,
          checkout_url: existingOrder.metadata.checkout_url,
          amount: existingOrder.total_amount,
          customer_fee: existingOrder.metadata.customer_fee || 0,
          total_amount: existingOrder.metadata.total_with_fee || existingOrder.total_amount,
          expired_at: existingOrder.metadata.expired_at,
          payment_method: existingOrder.metadata.payment_method || 'QRIS2'
        };
      } else {
        // Create new payment
        logger.dev('[Payment Page] Creating new payment');
        const paymentResult = await createPayment(resolvedParams.orderId);
        logger.dev('[Payment Page] Payment API Response:', paymentResult);

        if (!paymentResult.success) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          throw new Error((paymentResult as any).error || 'Failed to create payment');
        }

        paymentData = paymentResult.payment;

        // Wait a bit for database to be updated, then fetch order again to get updated metadata
        logger.dev('[Payment Page] Waiting for database update...');
        await new Promise(resolve => setTimeout(resolve, 1000));

        try {
          // Refetch order to get updated metadata
          const refetchResult = await getOrder(resolvedParams.orderId);

          if (!refetchResult.success) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            console.error(' [Payment Page] Refetch error:', (refetchResult as any).error);
            // Fallback: use payment data from API response to construct metadata
            logger.dev('[Payment Page] Using fallback metadata from API response');
            existingOrder.metadata = {
              qr_url: paymentData.qr_url,
              expired_at: paymentData.expired_at,
              checkout_url: paymentData.checkout_url,
              payment_trx_id: paymentData.trx_id,
              payment_ref_id: paymentData.ref_id,
              payment_method: paymentData.payment_method || 'QRIS2',
              customer_fee: paymentData.customer_fee || 0,
              total_with_fee: paymentData.total_amount || paymentData.amount
            };
            logger.dev('[Payment Page] Fallback metadata applied');
          } else {
            const updatedOrder = refetchResult.order;
            logger.dev('[Payment Page] Refetched order metadata:', updatedOrder?.metadata);

            // Update existingOrder with fresh data
            if (updatedOrder && updatedOrder.metadata) {
              existingOrder.metadata = updatedOrder.metadata;
              logger.dev('[Payment Page] Updated existingOrder metadata from database');
            } else {
              console.warn('[Payment Page] Refetched order has no metadata, using fallback');
              // Fallback if still no metadata
              existingOrder.metadata = {
                qr_url: paymentData.qr_url,
                expired_at: paymentData.expired_at,
                checkout_url: paymentData.checkout_url,
                payment_trx_id: paymentData.trx_id,
                payment_ref_id: paymentData.ref_id,
                payment_method: paymentData.payment_method || 'QRIS2',
                customer_fee: paymentData.customer_fee || 0,
                total_with_fee: paymentData.total_amount || paymentData.amount
              };
            }
          }
        } catch (refetchErr) {
          console.error(' [Payment Page] Refetch exception:', refetchErr);
          // Fallback on exception
          existingOrder.metadata = {
            qr_url: paymentData.qr_url,
            expired_at: paymentData.expired_at,
            checkout_url: paymentData.checkout_url,
            payment_trx_id: paymentData.trx_id,
            payment_ref_id: paymentData.ref_id,
            payment_method: paymentData.payment_method || 'QRIS2',
            customer_fee: paymentData.customer_fee || 0,
            total_with_fee: paymentData.total_amount || paymentData.amount
          };
          logger.dev('[Payment Page] Exception fallback metadata applied');
        }
      }

      logger.dev('[Payment Page] Final Payment Data:', paymentData);
      setPayment(paymentData);

      // Get order data
      setOrder({
        id: resolvedParams.orderId,
        user_name: existingOrder?.user_name || '',
        email: existingOrder?.email || '',
        total_amount: paymentData.amount,
        metadata: existingOrder?.metadata || {},
        payment_status: existingOrder?.payment_status || 'pending',
        // Default values for fields required by OrderData but not present in initial load
        currency: 'IDR',
        status: 'pending',
        payment_method: paymentData.payment_method || 'QRIS',
        notes: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        items: [],
        accounts: []
      });
    } catch (err) {
      console.error('Fetch payment error:', err);
      setError((err instanceof Error ? err.message : String(err)) || 'Terjadi kesalahan');
    } finally {
      setLoading(false);
    }
  }, [resolvedParams.orderId, resolvedParams.slug, router]);

  // ... useEffect for fetchPaymentData ...

  const handleCancel = async () => {
    if (!confirm('Apakah Anda yakin ingin membatalkan pesanan ini?')) {
      return;
    }

    setCancelling(true);

    try {
      const result = await cancelOrder(resolvedParams.orderId);

      if (!result.success) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        throw new Error((result as any).error || 'Failed to cancel order');
      }

      alert('Pesanan berhasil dibatalkan');
      router.push(`/store/${resolvedParams.slug}`);
    } catch (err) {
      console.error('Cancel error:', err);
      alert((err instanceof Error ? err.message : String(err)) || 'Gagal membatalkan pesanan');
    } finally {
      setCancelling(false);
    }
  };

  const formatTime = (seconds: number) => {
    if (seconds <= 0) return '0:00';

    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(price);
  };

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
      <StorefrontLayout slug={resolvedParams.slug} storeName={storeData?.store.name || 'Store'} storeUsername={storeData?.bot.username || ''} storeLogo={storeData?.store.logo_url || undefined} telegramLink={storeData?.bot.telegram_link}>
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
    <StorefrontLayout slug={resolvedParams.slug} storeName={storeData?.store.name || 'Store'} storeUsername={storeData?.bot.username || ''} storeLogo={storeData?.store.logo_url || undefined} telegramLink={storeData?.bot.telegram_link}>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link href={`/store/${resolvedParams.slug}`} className="inline-flex items-center space-x-2 text-slate-400 hover:text-white transition-colors mb-4">
            <ArrowLeft className="w-5 h-5" />
            <span>Kembali ke Toko</span>
          </Link>

          <h1 className="text-3xl font-bold text-white mb-2">Pembayaran QRIS</h1>
          <p className="text-slate-400">Scan QR code untuk menyelesaikan pembayaran</p>
        </div>

        {/* Payment Status - Show success message when paid */}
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

        {/* Countdown */}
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
            {countdown > 0 && countdown < 300 && <p className="text-orange-400 text-sm mt-2">Segera selesaikan pembayaran Anda!</p>}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* QR Code */}
          <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
            <h2 className="text-xl font-bold text-white mb-4">QR Code</h2>
            <div className="bg-white rounded-lg p-6 min-h-[300px] flex items-center justify-center">
              {payment && payment.qr_url ? (
                <Image
                  src={payment.qr_url}
                  alt="QR Code"
                  width={400}
                  height={400}
                  className="w-full max-w-sm mx-auto h-auto"
                  onLoad={() => {
                    logger.dev('[Payment] QR image loaded successfully:', payment.qr_url);
                  }}
                  onError={() => {
                    console.error(' [Payment] QR image failed to load:', payment.qr_url);
                  }}
                />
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
            {payment?.checkout_url && (
              <div className="mt-4 text-center space-y-2">
                <a href={payment.checkout_url} target="_blank" rel="noopener noreferrer" className="inline-block w-full px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium">
                  Buka Halaman Pembayaran Sakurupiah
                </a>
                <p className="text-xs text-slate-500">Atau scan QR code di atas dengan aplikasi e-wallet Anda</p>
              </div>
            )}
          </div>

          {/* Payment Info */}
          <div className="space-y-6">
            {/* Amount Details */}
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

            {/* Instructions */}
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

            {/* Status */}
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

            {/* Cancel Button */}
            <button onClick={handleCancel} disabled={cancelling} className="w-full px-6 py-3 bg-red-600/20 hover:bg-red-600/30 border border-red-500/50 text-red-400 rounded-lg transition-colors font-medium flex items-center justify-center space-x-2 disabled:opacity-50">
              <X className="w-5 h-5" />
              <span>{cancelling ? 'Membatalkan...' : 'Batalkan Pesanan'}</span>
            </button>
          </div>
        </div>
      </div>
    </StorefrontLayout>
  );
}
