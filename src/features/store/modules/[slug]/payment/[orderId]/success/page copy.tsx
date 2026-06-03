'use client'

import { use, useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle, ArrowLeft } from 'lucide-react'

interface OrderData {
  id: string
  user_name: string
  email: string
  total_amount: number
  status: string
  payment_status: string
  created_at: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  metadata: any
}

export default function PaymentSuccessPage({
  params
}: {
  params: Promise<{ slug: string; orderId: string }>
}) {
  const resolvedParams = use(params)
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [order, setOrder] = useState<OrderData | null>(null)
  const [_storeName, setStoreName] = useState('')
  const [countdown, setCountdown] = useState(3)
  const [redirecting, setRedirecting] = useState(false)

  const handleRedirect = useCallback(() => {
    setRedirecting(true)
    router.push(`/store/${resolvedParams.slug}/invoice/${resolvedParams.orderId}`)
  }, [resolvedParams.orderId, resolvedParams.slug, router])

  const fetchOrderData = useCallback(async () => {
    try {
      setLoading(true)

      // Get storefront data
      const storeResponse = await fetch(`/api/storefront/${resolvedParams.slug}`)
      const storeResult = await storeResponse.json()

      if (storeResponse.ok && storeResult.success) {
        setStoreName(storeResult.store.name)
      }

      // Get order data from API
      const orderResponse = await fetch(`/api/storefront/orders/${resolvedParams.orderId}`)
      const orderResult = await orderResponse.json()

      if (!orderResponse.ok || !orderResult.success) {
        throw new Error(orderResult.error || 'Failed to fetch order')
      }

      const orderData = orderResult.order
      if (orderData) {
        setOrder(orderData as OrderData)
      }
    } catch (err) {
      console.error('Fetch order error:', err)
    } finally {
      setLoading(false)
    }
  }, [resolvedParams.orderId, resolvedParams.slug])

  useEffect(() => {
    fetchOrderData()
  }, [fetchOrderData])

  // Auto-redirect countdown (3 seconds)
  useEffect(() => {
    if (!order || loading) return

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          handleRedirect()
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [order, loading, handleRedirect])

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(price)
  }

  const _formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short'
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-slate-300">Memuat data pesanan...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        {/* Animated Success Card */}
        <div className="relative">
          {/* Animated circles in background */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-32 h-32 bg-green-500/20 rounded-full animate-ping"></div>
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-24 h-24 bg-green-500/30 rounded-full animate-pulse"></div>
          </div>

          {/* Main content */}
          <div className="relative bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-2xl p-8 text-center shadow-2xl">
            {/* Success Icon with animation */}
            <div className="mb-6">
              <div className="w-24 h-24 bg-gradient-to-br from-green-400 to-green-600 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce">
                <CheckCircle className="w-14 h-14 text-white" strokeWidth={2.5} />
              </div>
              <h1 className="text-4xl font-bold text-white mb-3 animate-fade-in">
                Pembayaran Berhasil!
              </h1>
              <p className="text-slate-300 text-lg">
                Terima kasih atas pembayaran Anda
              </p>
            </div>

            {/* Order Summary */}
            {order && (
              <div className="bg-slate-900/50 rounded-xl p-6 mb-6">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Order ID</span>
                    <span className="text-white font-mono text-sm bg-slate-800 px-3 py-1 rounded">
                      #{order.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-3 border-t border-slate-700">
                    <span className="text-white font-semibold text-lg">Total Dibayar</span>
                    <span className="text-green-400 font-bold text-xl">
                      {formatPrice(order.total_amount)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* PIN Email Info */}
            <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
              <p className="text-blue-300 text-sm leading-relaxed">
                 <strong>PIN akses</strong> telah dikirim ke email Anda.<br />
                <span className="text-slate-400 text-xs">Cek inbox atau folder spam</span>
              </p>
            </div>

            {/* Auto-redirect countdown */}
            {!redirecting && countdown > 0 && (
              <div className="mb-6">
                <div className="inline-flex items-center gap-3 bg-slate-900/50 px-6 py-3 rounded-full">
                  <div className="relative">
                    <div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div>
                  </div>
                  <p className="text-slate-300 text-sm">
                    Mengarahkan ke invoice dalam <span className="font-bold text-white text-lg">{countdown}</span> detik
                  </p>
                </div>
              </div>
            )}

            {redirecting && (
              <div className="mb-6">
                <div className="inline-flex items-center gap-3 bg-slate-900/50 px-6 py-3 rounded-full">
                  <div className="w-5 h-5 border-3 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div>
                  <p className="text-slate-300 text-sm">Memuat invoice...</p>
                </div>
              </div>
            )}

            {/* Manual actions */}
            <div className="space-y-3">
              <button
                onClick={handleRedirect}
                disabled={redirecting}
                className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-medium"
              >
                {redirecting ? 'Memuat...' : 'Lihat Invoice Sekarang'}
              </button>

              <Link
                href={`/store/${resolvedParams.slug}`}
                className="inline-flex items-center justify-center w-full px-6 py-3 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors text-sm"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Kembali ke Toko
              </Link>
            </div>
          </div>
        </div>

        {/* Additional Info */}
        <div className="mt-6 text-center text-sm text-slate-400">
          <p>Jika ada pertanyaan, silakan hubungi admin toko</p>
        </div>
      </div>

      {/* CSS Animations */}
      <style jsx>{`
        @keyframes fade-in {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-fade-in {
          animation: fade-in 0.5s ease-out;
        }
      `}</style>
    </div>
  )
}
