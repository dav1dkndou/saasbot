'use client';

import { use, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { CheckCircle2, XCircle, Clock, RefreshCw, ArrowLeft, Loader2 } from 'lucide-react';

type OrderData = {
  id: string;
  store: {
    name: string;
    slug: string;
    logo_url: string | null;
  };
  total_amount: number;
  customer_fee: number;
  fee_percentage: string;
  total_with_fee: number;
  currency: string;
  status: string;
  payment_status: string;
  payment_method: string;
  created_at: string;
  payment: {
    invoice: string;
    ref_id: string;
    qr_link: string;
    payment_link: string;
    expires_at: string;
    customer_fee: number;
    fee_percentage: string;
  };
  is_expired: boolean;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const orderCache = new Map<string, CacheEntry<OrderData>>();
const ORDER_CACHE_TTL_MS = 5000;

function getCachedOrder(invoice: string): OrderData | null {
  const key = `checkout:order:${invoice}`;
  const entry = orderCache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    orderCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedOrder(invoice: string, order: OrderData) {
  const key = `checkout:order:${invoice}`;
  orderCache.set(key, {
    value: order,
    expiresAt: Date.now() + ORDER_CACHE_TTL_MS
  });
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
  }).format(amount);
}

function formatTime(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function CheckoutPage({ params }: { params: Promise<{ invoice: string }> }) {
  const resolvedParams = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchOrder = useCallback(
    async (showLoader = false) => {
      try {
        if (showLoader) {
          setIsRefreshing(true);
        }

        const cached = getCachedOrder(resolvedParams.invoice);
        if (cached && !showLoader) {
          setOrder(cached);
          setError(null);

          if (cached.payment.expires_at) {
            const expiresAt = new Date(cached.payment.expires_at).getTime();
            const now = Date.now();
            const diff = Math.max(0, Math.floor((expiresAt - now) / 1000));
            setTimeLeft(diff);
          }

          if (cached.payment_status === 'paid') {
            setTimeout(() => {
              router.push(`/store/${cached.store.slug}`);
            }, 2000);
          }

          setLoading(false);
          return;
        }

        const response = await fetch(`/api/checkout/${resolvedParams.invoice}`);
        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error || 'Failed to fetch order');
        }

        const nextOrder = data.order as OrderData;
        setCachedOrder(resolvedParams.invoice, nextOrder);
        setOrder(nextOrder);
        setError(null);

        if (nextOrder.payment.expires_at) {
          const expiresAt = new Date(nextOrder.payment.expires_at).getTime();
          const now = Date.now();
          const diff = Math.max(0, Math.floor((expiresAt - now) / 1000));
          setTimeLeft(diff);
        }

        if (nextOrder.payment_status === 'paid') {
          setTimeout(() => {
            router.push(`/store/${nextOrder.store.slug}`);
          }, 2000);
        }
      } catch (err) {
        console.error('Error fetching order:', err);
        setError(err instanceof Error ? err.message : 'Failed to load order');
      } finally {
        setLoading(false);
        if (showLoader) {
          setIsRefreshing(false);
        }
      }
    },
    [resolvedParams.invoice, router]
  );

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  useEffect(() => {
    if (!order || order.payment_status === 'paid' || order.is_expired) {
      return;
    }

    const pollInterval = setInterval(() => {
      fetchOrder(false);
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [order, fetchOrder]);

  useEffect(() => {
    if (timeLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft(prev => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
          <p className="text-gray-400">Loading checkout...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Order Not Found</h1>
          <p className="text-gray-400 mb-6">{error || 'The order you are looking for does not exist.'}</p>
          <button
            onClick={() => router.push('/')}
            className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  if (order.payment_status === 'paid') {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <CheckCircle2 className="w-20 h-20 text-green-500 mx-auto mb-4" />
          <h1 className="text-3xl font-bold text-white mb-2">Payment Successful!</h1>
          <p className="text-gray-400 mb-6">Your payment has been confirmed. Redirecting you to the store...</p>
          <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4 mb-6">
            <p className="text-sm text-gray-400 mb-1">Transaction ID</p>
            <p className="font-mono text-sm text-white break-all">{order.payment.invoice}</p>
          </div>
          <Loader2 className="w-6 h-6 animate-spin text-green-500 mx-auto" />
        </div>
      </div>
    );
  }

  if (order.payment_status === 'failed' || order.status === 'cancelled') {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Payment Cancelled</h1>
          <p className="text-gray-400 mb-6">This payment has been cancelled. Please create a new order if you wish to continue.</p>
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6">
            <p className="text-sm text-gray-400 mb-1">Transaction ID</p>
            <p className="font-mono text-sm text-white break-all">{order.payment.invoice}</p>
          </div>
          <button
            onClick={() => router.push(`/store/${order.store.slug}`)}
            className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            Back to Store
          </button>
        </div>
      </div>
    );
  }

  if (order.is_expired || timeLeft === 0) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <Clock className="w-16 h-16 text-orange-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Payment Expired</h1>
          <p className="text-gray-400 mb-6">This payment link has expired. Please create a new order.</p>
          <button
            onClick={() => router.push(`/store/${order.store.slug}`)}
            className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            Back to Store
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B1120] py-8 px-4">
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
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
                  />
                </svg>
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
              <span className="font-semibold">Waktu tersisa: {formatTime(timeLeft)}</span>
            </div>
          </div>

          <button
            onClick={() => fetchOrder(true)}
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
            onClick={() => router.push(`/store/${order.store.slug}`)}
            className="inline-flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Toko
          </button>
        </div>
      </div>
    </div>
  );
}
