'use client';

import { use, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { CheckCircle2, XCircle, Clock, RefreshCw, ArrowLeft, Loader2, QrCode, Crown, Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
import { withAppBasePath } from '@/lib/url-utils';

interface SubscriptionInvoiceData {
  id: string;
  invoice: string;
  user_id: string;
  plan_slug: string;
  plan_name: string;
  plan_icon?: string;
  total_amount: number;
  customer_fee: number;
  total_with_fee: number;
  payment_status: string;
  payment_method: string;
  payment_gateway?: 'sekalipay' | 'sakurupiah' | 'unknown';
  created_at: string;
  payment: {
    qr_link: string | null;
    payment_link: string | null;
    expires_at: string;
  };
  is_expired: boolean;
}

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const invoiceCache = new Map<string, CacheEntry<SubscriptionInvoiceData>>();
const INVOICE_CACHE_TTL_MS = 5000;

function getCachedInvoice(invoiceId: string): SubscriptionInvoiceData | null {
  const key = `subscription:invoice:${invoiceId}`;
  const entry = invoiceCache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    invoiceCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedInvoice(invoiceId: string, data: SubscriptionInvoiceData): void {
  const key = `subscription:invoice:${invoiceId}`;
  invoiceCache.set(key, {
    value: data,
    expiresAt: Date.now() + INVOICE_CACHE_TTL_MS
  });
}

function isPaymentSuccessful(status: string): boolean {
  return ['paid', 'completed', 'success'].includes((status || '').toLowerCase());
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
  }).format(amount);
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function SubscriptionInvoicePage({ params }: { params: Promise<{ invoice: string }> }) {
  const resolvedParams = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [invoice, setInvoice] = useState<SubscriptionInvoiceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [redirectCountdown, setRedirectCountdown] = useState(3);

  const invoiceId = resolvedParams?.invoice || '';

  const updateTimeLeft = useCallback((expiresAt: string) => {
    const expiresAtMs = new Date(expiresAt).getTime();
    const now = Date.now();
    const diff = Math.max(0, Math.floor((expiresAtMs - now) / 1000));
    setTimeLeft(diff);
  }, []);

  const handleSuccessState = useCallback((data: SubscriptionInvoiceData) => {
    if (isPaymentSuccessful(data.payment_status)) {
      toast.success('Berhasil Upgrade!', {
        description: `Plan ${data.plan_name} Anda sudah aktif`,
        duration: 3000
      });
      setRedirectCountdown(3);
    }
  }, []);

  const triggerAutoPaymentCheck = useCallback((data: SubscriptionInvoiceData, currentInvoiceId: string, refetch: () => Promise<void>) => {
    if (data.payment_status !== 'pending') {
      return;
    }

    const gateway = data.payment_gateway || 'sekalipay';
    const checkEndpoint = gateway === 'sakurupiah' ? '/api/subscription/check-payment-sakurupiah' : '/api/subscription/check-payment-sekalipay';

    fetch(withAppBasePath(checkEndpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice: currentInvoiceId })
    })
      .then(res => res.json())
      .then(checkData => {
        if (checkData.payment_status && checkData.payment_status !== 'pending') {
          setTimeout(() => {
            void refetch();
          }, 500);
        }
      })
      .catch(err => {
        console.error('Auto-check error:', err);
      });
  }, []);

  const fetchInvoice = useCallback(
    async (showLoader = false) => {
      try {
        if (showLoader) {
          setIsRefreshing(true);
        }

        if (!invoiceId || invoiceId === 'undefined' || invoiceId === 'null') {
          throw new Error('Invoice ID tidak valid. Silakan buat pembayaran ulang dari halaman subscription.');
        }

        const cached = getCachedInvoice(invoiceId);
        if (cached && !showLoader) {
          setInvoice(cached);
          setError(null);
          updateTimeLeft(cached.payment.expires_at);
          handleSuccessState(cached);
          triggerAutoPaymentCheck(cached, invoiceId, async () => fetchInvoice(false));
          setLoading(false);
          return;
        }

        const response = await fetch(withAppBasePath(`/api/subscription/invoice/${invoiceId}`));
        const responseText = await response.text();

        let data: { success?: boolean; error?: string; invoice?: SubscriptionInvoiceData } = {};
        try {
          data = responseText ? JSON.parse(responseText) : {};
        } catch {
          throw new Error('Respons server tidak valid. Silakan refresh halaman dan coba lagi.');
        }

        if (!response.ok || !data.success || !data.invoice) {
          throw new Error(data.error || 'Failed to fetch invoice');
        }

        setCachedInvoice(invoiceId, data.invoice);
        setInvoice(data.invoice);
        setError(null);
        updateTimeLeft(data.invoice.payment.expires_at);
        handleSuccessState(data.invoice);
        triggerAutoPaymentCheck(data.invoice, invoiceId, async () => fetchInvoice(false));
      } catch (err) {
        console.error('Error fetching invoice:', err);
        setError(err instanceof Error ? err.message : 'Failed to load invoice');
      } finally {
        setLoading(false);
        if (showLoader) {
          setIsRefreshing(false);
        }
      }
    },
    [handleSuccessState, invoiceId, triggerAutoPaymentCheck, updateTimeLeft]
  );

  const manualCheckPayment = useCallback(async () => {
    try {
      setIsRefreshing(true);

      const response = await fetch(withAppBasePath('/api/subscription/check-payment-sekalipay'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          invoice: invoiceId,
          userId: invoice?.user_id,
          transactionId: invoice?.id
        })
      });

      const responseText = await response.text();
      const data = responseText ? JSON.parse(responseText) : {};

      if (!response.ok) {
        throw new Error(data.error || 'Failed to check payment');
      }

      if (data.success && data.subscription_activated) {
        toast.success('Payment verified!', {
          description: data.message || 'Subscription activated successfully'
        });
        await fetchInvoice(false);
      } else {
        toast.info('Payment Status', {
          description: data.message || 'Payment is still pending'
        });
      }
    } catch (err) {
      console.error('Error checking payment:', err);
      toast.error('Check Failed', {
        description: err instanceof Error ? err.message : 'Failed to check payment status'
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchInvoice, invoice?.id, invoice?.user_id, invoiceId]);

  const copyInvoice = useCallback(() => {
    if (!invoice?.invoice) {
      return;
    }
    navigator.clipboard.writeText(invoice.invoice);
    setCopied(true);
    toast.success('Invoice number copied!');
    setTimeout(() => setCopied(false), 2000);
  }, [invoice?.invoice]);

  useEffect(() => {
    void fetchInvoice();
  }, [fetchInvoice]);

  useEffect(() => {
    if (!invoice || isPaymentSuccessful(invoice.payment_status) || invoice.is_expired) {
      return;
    }

    const pollInterval = setInterval(() => {
      void fetchInvoice(false);
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [fetchInvoice, invoice]);

  useEffect(() => {
    if (timeLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft(prev => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft]);

  useEffect(() => {
    if (!(invoice && isPaymentSuccessful(invoice.payment_status) && redirectCountdown > 0)) {
      return;
    }

    const timer = setInterval(() => {
      setRedirectCountdown(prev => {
        if (prev <= 1) {
          window.location.href = withAppBasePath('/dashboard');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [invoice, redirectCountdown]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
          <p className="text-gray-400">Loading invoice...</p>
        </div>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Invoice Not Found</h1>
          <p className="text-gray-400 mb-6">{error || 'The invoice you are looking for does not exist.'}</p>
          <button onClick={() => router.push('/dashboard')} className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <ArrowLeft className="w-5 h-5" />
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (isPaymentSuccessful(invoice.payment_status)) {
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
    );
  }

  if (invoice.is_expired || timeLeft === 0) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <Clock className="w-16 h-16 text-orange-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Invoice Expired</h1>
          <p className="text-gray-400 mb-6">This payment link has expired. Please create a new subscription.</p>
          <button onClick={() => router.push('/dashboard')} className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <ArrowLeft className="w-5 h-5" />
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (invoice.payment_status === 'failed') {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4">
        <div className="bg-[#1a2332] border border-gray-800 rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Payment Failed</h1>
          <p className="text-gray-400 mb-6">This payment has failed. Please try again or contact support.</p>
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6">
            <p className="text-sm text-gray-400 mb-1">Invoice Number</p>
            <p className="font-mono text-sm text-white break-all">{invoice.invoice}</p>
          </div>
          <button onClick={() => router.push('/dashboard')} className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <ArrowLeft className="w-5 h-5" />
            Back to Dashboard
          </button>
        </div>
      </div>
    );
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
              <div className="flex items-center gap-2">
                <p className="text-sm text-blue-400">
                  Invoice: <span className="font-mono">{invoice.invoice}</span>
                </p>
              </div>
              <button onClick={copyInvoice} className="p-1.5 hover:bg-blue-500/20 rounded transition-colors">
                {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-blue-400" />}
              </button>
            </div>
          </div>

          {invoice.payment.qr_link ? (
            <div className="bg-white border-2 border-gray-700 rounded-xl p-6 mb-6">
              <Image src={invoice.payment.qr_link} alt="QRIS Code" width={300} height={300} className="w-full h-auto" priority />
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
                  <span className="text-blue-400 font-bold text-lg">{formatCurrency(invoice.total_with_fee)}</span>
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

          <button onClick={() => void manualCheckPayment()} disabled={isRefreshing} className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mb-4">
            {isRefreshing ? (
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
            <p className="text-xs text-gray-500">Halaman akan otomatis terupdate setelah pembayaran berhasil</p>
          </div>
        </div>

        <div className="bg-[#1a2332] border border-gray-800 rounded-b-2xl shadow-xl p-4 text-center">
          <p className="text-xs text-gray-500">
            Powered by <span className="font-semibold text-gray-400">{process.env.NEXT_PUBLIC_APP_NAME || 'RunCubesApps'}</span>
          </p>
        </div>

        <div className="mt-6 text-center">
          <button onClick={() => router.push('/dashboard')} className="inline-flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
