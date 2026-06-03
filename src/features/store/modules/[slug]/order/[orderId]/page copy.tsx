'use client'

import { use, useState } from 'react'
import Link from 'next/link'
import {
  Package,
  ArrowLeft,
  CheckCircle,
  Clock,
  Mail,
  User,
  Phone,
    Lock,
  Eye,
  EyeOff,
  Copy,
  Check
} from 'lucide-react'
import Image from 'next/image'
import StorefrontLayout from '@/components/storefront/StorefrontLayout'

import { verifyOrderPin, OrderData } from '@/features/store/api/storefrontApi'

// ... existing imports ...

export default function OrderDetailPage({
  params
}: {
  params: Promise<{ slug: string; orderId: string }>
}) {
  const resolvedParams = use(params)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [order, setOrder] = useState<OrderData | null>(null)
  const [pin, setPin] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [verified, setVerified] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const result = await verifyOrderPin(resolvedParams.orderId, pin)

      if (!result.success) {
        throw new Error(result.error || 'PIN salah')
      }

      setOrder(result.order!)
      setVerified(true)

    } catch (err) {
      console.error('Verify PIN error:', err)
      setError((err instanceof Error ? err.message : String(err)) || 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(price)
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getStatusBadge = (status: string) => {
    const statusMap: { [key: string]: { color: string; text: string } } = {
      pending: { color: 'bg-yellow-500/20 text-yellow-400', text: 'Menunggu' },
      confirmed: { color: 'bg-green-500/20 text-green-400', text: 'Dikonfirmasi' },
      processing: { color: 'bg-blue-500/20 text-blue-400', text: 'Diproses' },
      shipped: { color: 'bg-purple-500/20 text-purple-400', text: 'Dikirim' },
      delivered: { color: 'bg-green-500/20 text-green-400', text: 'Selesai' },
      cancelled: { color: 'bg-red-500/20 text-red-400', text: 'Dibatalkan' }
    }

    const statusInfo = statusMap[status] || statusMap.pending

    return (
      <span className={`px-3 py-1 text-sm font-semibold rounded-full ${statusInfo.color}`}>
        {statusInfo.text}
      </span>
    )
  }

  const getPaymentStatusBadge = (status: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const statusMap: { [key: string]: { color: string; text: string; icon: any } } = {
      pending: { color: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/50', text: 'Menunggu Pembayaran', icon: Clock },
      paid: { color: 'bg-green-500/20 text-green-400 border-green-500/50', text: 'Sudah Dibayar', icon: CheckCircle },
      confirmed: { color: 'bg-green-500/20 text-green-400 border-green-500/50', text: 'Pembayaran Dikonfirmasi', icon: CheckCircle },
      failed: { color: 'bg-red-500/20 text-red-400 border-red-500/50', text: 'Pembayaran Gagal', icon: Clock }
    }

    const statusInfo = statusMap[status] || statusMap.pending
    const Icon = statusInfo.icon

    return (
      <div className={`flex items-center space-x-2 px-4 py-3 rounded-lg border ${statusInfo.color}`}>
        <Icon className="w-5 h-5" />
        <span className="font-semibold">{statusInfo.text}</span>
      </div>
    )
  }

  const copyToClipboard = async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  if (!verified) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8">
          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <Lock className="w-8 h-8 text-blue-400" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Verifikasi PIN</h2>
            <p className="text-slate-400">
              Masukkan PIN yang telah dikirim ke email Anda
            </p>
          </div>

          <form onSubmit={handleVerifyPin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                PIN (6 digit)
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  required
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-4 py-3 bg-slate-900 border border-slate-600 rounded-lg text-white text-center text-2xl tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPin(!showPin)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                >
                  {showPin ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500/50 rounded-lg p-3">
                <p className="text-red-400 text-sm text-center">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || pin.length !== 6}
              className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 text-white rounded-lg font-medium transition-colors"
            >
              {loading ? 'Memverifikasi...' : 'Verifikasi'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-sm text-slate-400">
              Tidak menerima PIN?{' '}
              <button className="text-blue-400 hover:text-blue-300">
                Kirim Ulang
              </button>
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-slate-300">Memuat detail order...</p>
        </div>
      </div>
    )
  }

  return (
    <StorefrontLayout
      slug={resolvedParams.slug}
      storeName={order.store?.name || 'Store'}
      storeUsername=""
      storeLogo={order.store?.logo_url}
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href={`/store/${resolvedParams.slug}`}
            className="inline-flex items-center space-x-2 text-slate-400 hover:text-white transition-colors mb-4"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Kembali ke Toko</span>
          </Link>

          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-white mb-2">Detail Order</h1>
              <p className="text-slate-400">Order #{order.order_number}</p>
            </div>
            {getStatusBadge(order.status)}
          </div>
        </div>

        {/* Payment Status */}
        <div className="mb-6">
          {getPaymentStatusBadge(order.payment_status)}
        </div>

        {/* Customer Info */}
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6 mb-6">
          <h2 className="text-xl font-bold text-white mb-4">Informasi Customer</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center space-x-3">
              <User className="w-5 h-5 text-slate-400" />
              <div>
                <p className="text-sm text-slate-400">Nama</p>
                <p className="text-white font-medium">{order.user_name}</p>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <Mail className="w-5 h-5 text-slate-400" />
              <div>
                <p className="text-sm text-slate-400">Email</p>
                <p className="text-white font-medium">{order.email}</p>
              </div>
            </div>
            {order.metadata?.customer_phone && (
              <div className="flex items-center space-x-3">
                <Phone className="w-5 h-5 text-slate-400" />
                <div>
                  <p className="text-sm text-slate-400">WhatsApp</p>
                  <p className="text-white font-medium">{order.metadata.customer_phone}</p>
                </div>
              </div>
            )}
            <div className="flex items-center space-x-3">
              <Clock className="w-5 h-5 text-slate-400" />
              <div>
                <p className="text-sm text-slate-400">Tanggal Order</p>
                <p className="text-white font-medium">{formatDate(order.created_at)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Order Items */}
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6 mb-6">
          <h2 className="text-xl font-bold text-white mb-4">Produk</h2>
          <div className="space-y-4">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center space-x-4 pb-4 border-b border-slate-700 last:border-0">
                <div className="w-20 h-20 bg-slate-900 rounded-lg overflow-hidden flex-shrink-0 relative">
                  {item.image_url ? (
                    <Image src={item.image_url} alt={item.product_name} fill sizes="80px" className="object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Package className="w-8 h-8 text-slate-600" />
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-white">{item.product_name}</h3>
                  {item.variant_name && (
                    <p className="text-sm text-slate-400">{item.variant_name}</p>
                  )}
                  <p className="text-sm text-slate-500 mt-1">
                    {item.quantity}x {formatPrice(item.price)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-blue-400">{formatPrice(item.total)}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-700">
            <div className="flex justify-between items-center">
              <span className="text-lg font-semibold text-white">Total</span>
              <span className="text-2xl font-bold text-blue-400">{formatPrice(order.total_amount)}</span>
            </div>
          </div>
        </div>

        {/* Digital Accounts */}
        {order.digital_accounts && order.digital_accounts.length > 0 && (
          <div className="bg-gradient-to-br from-green-500/10 to-blue-500/10 border border-green-500/50 rounded-lg p-6">
            <div className="flex items-center space-x-2 mb-4">
              <CheckCircle className="w-6 h-6 text-green-400" />
              <h2 className="text-xl font-bold text-white">Akun Digital Anda</h2>
            </div>

            {order.digital_accounts.map((item, itemIndex) => (
              <div key={itemIndex} className="mb-6 last:mb-0">
                <h3 className="font-semibold text-white mb-3">
                  {item.product_name}
                  {item.variant_name && ` - ${item.variant_name}`}
                </h3>

                <div className="space-y-3">
                  {item.accounts.map((account, accIndex) => (
                    <div key={accIndex} className="bg-slate-900/50 rounded-lg p-4 space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-sm font-medium text-white">Email / Username</label>
                          <button
                            onClick={() => copyToClipboard(account.email, accIndex * 2)}
                            className="text-blue-400 hover:text-blue-300 transition-colors"
                          >
                            {copiedIndex === accIndex * 2 ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <div className="bg-slate-800 border border-slate-600 rounded px-3 py-2 text-white font-mono text-sm">
                          {account.email}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-sm font-medium text-slate-300">Password</label>
                          <button
                            onClick={() => copyToClipboard(account.password, accIndex * 2 + 1)}
                            className="text-blue-400 hover:text-blue-300 transition-colors"
                          >
                            {copiedIndex === accIndex * 2 + 1 ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <div className="bg-slate-800 border border-slate-600 rounded px-3 py-2 text-white font-mono text-sm">
                          {account.password}
                        </div>
                      </div>

                      {account.notes && (
                        <div className="bg-blue-500/10 border border-blue-500/30 rounded p-3">
                          <p className="text-sm text-blue-300">{account.notes}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <div className="mt-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
              <p className="text-sm text-yellow-300">
                <strong>Penting:</strong> Simpan informasi akun ini dengan aman. Jangan bagikan kepada siapa pun.
              </p>
            </div>
          </div>
        )}

        {/* Payment Info */}
        <div className="mt-6 bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
          <h2 className="text-xl font-bold text-white mb-4">Informasi Pembayaran</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-400">Metode Pembayaran</span>
              <span className="text-white font-medium uppercase">{order.payment_method}</span>
            </div>
            {order.metadata?.payment_method && (
              <div className="flex justify-between">
                <span className="text-slate-400">Jenis QRIS</span>
                <span className="text-white font-medium">{order.metadata.payment_method}</span>
              </div>
            )}
            {order.metadata?.customer_fee && (
              <div className="flex justify-between">
                <span className="text-slate-400">Biaya Admin</span>
                <span className="text-white font-medium">{formatPrice(order.metadata.customer_fee)}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </StorefrontLayout>
  )
}
