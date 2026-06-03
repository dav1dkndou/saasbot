'use client'

import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useOrderDetail, OrderDetailContent } from '@/features/orders'
import {
  ArrowLeft,
  Package,
  User,
  CreditCard,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  ExternalLink,
  Copy,
  FileText,
  Key,
  ChevronDown,
  ChevronUp,
  Download
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { toast } from 'sonner'


export default function OrderDetailPage() {
  const params = useParams()
  const router = useRouter()
  const orderId = params.id as string

  const { data: response, isLoading: loading, error: queryError } = useOrderDetail(orderId)
  const order = response?.order || null
  const error = queryError?.message || null
  const [showAllAccounts, setShowAllAccounts] = useState(false)
  const ACCOUNTS_PREVIEW_LIMIT = 5

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-5 h-5 text-green-400" />
      case 'pending':
        return <Clock className="w-5 h-5 text-yellow-400" />
      case 'failed':
        return <XCircle className="w-5 h-5 text-red-400" />
      case 'cancelled':
        return <AlertCircle className="w-5 h-5 text-gray-400" />
      default:
        return <Clock className="w-5 h-5 text-gray-400" />
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-500/20 text-green-300 border-green-500/30'
      case 'pending':
        return 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30'
      case 'failed':
        return 'bg-red-500/20 text-red-300 border-red-500/30'
      case 'cancelled':
        return 'bg-gray-500/20 text-gray-300 border-gray-500/30'
      default:
        return 'bg-gray-500/20 text-gray-300 border-gray-500/30'
    }
  }

  const getStatusText = (status: string) => {
    switch (status) {
      case 'completed':
        return 'Selesai'
      case 'pending':
        return 'Pending'
      case 'failed':
        return 'Gagal'
      case 'cancelled':
        return 'Dibatalkan'
      default:
        return status
    }
  }


  const handleCopyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(orderId)
      toast.success('Order ID berhasil disalin!')
    } catch (_error) {
      toast.error('Gagal menyalin Order ID')
    }
  }

  const handleCopyAccount = async (email: string, password: string) => {
    try {
      await navigator.clipboard.writeText(`${email}:${password}`)
      toast.success('Akun berhasil disalin!')
    } catch (_error) {
      toast.error('Gagal menyalin akun')
    }
  }

  const handleCopyAllAccounts = async () => {
    if (!order?.product_accounts?.length) return

    try {
      const allAccounts = order.product_accounts
        .map(acc => `${acc.email}:${acc.password}`)
        .join('\n')
      await navigator.clipboard.writeText(allAccounts)
      toast.success(`${order.product_accounts.length} akun berhasil disalin!`)
    } catch (_error) {
      toast.error('Gagal menyalin semua akun')
    }
  }

  const handleExportAccounts = () => {
    if (!order?.product_accounts?.length) return

    const content = order.product_accounts
      .map(acc => `${acc.email}:${acc.password}`)
      .join('\n')

    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `order-${orderId.slice(0, 8)}-accounts.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    toast.success('File berhasil diunduh!')
  }

  const handleBackToDashboard = () => {
    router.push('/dashboard/transactions')
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-6">
        <div className="max-w-4xl mx-auto">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-slate-700 rounded w-1/3"></div>
            <div className="h-64 bg-slate-700 rounded"></div>
            <div className="h-32 bg-slate-700 rounded"></div>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-6">
        <div className="max-w-4xl mx-auto">
          <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
            <h3 className="text-red-400 font-semibold mb-2">Error</h3>
            <p className="text-red-300 mb-4">{error}</p>
            <button
              type="button"
              onClick={handleBackToDashboard}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              Kembali ke Dashboard
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-6">
        <div className="max-w-4xl mx-auto">
          <div className="text-center py-12">
            <h3 className="text-white font-semibold mb-2">Order tidak ditemukan</h3>
            <p className="text-white/60 mb-4">Order dengan ID tersebut tidak ditemukan</p>
            <button
              type="button"
              onClick={handleBackToDashboard}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              Kembali ke Dashboard
            </button>
          </div>
        </div>
      </div>
    )
  }

  const hasDigitalProducts = order.product_accounts && order.product_accounts.length > 0
  const accountsToShow = showAllAccounts
    ? order.product_accounts
    : order.product_accounts?.slice(0, ACCOUNTS_PREVIEW_LIMIT)
  const hasMoreAccounts = (order.product_accounts?.length || 0) > ACCOUNTS_PREVIEW_LIMIT

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-4 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={handleBackToDashboard}
              className="p-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors touch-target"
              title="Kembali ke dashboard"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white mb-1 sm:mb-2">Detail Order</h1>
              <p className="text-white/60 text-sm sm:text-base">Order ID: {orderId.slice(0, 8)}...</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleCopyOrderId}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors flex items-center gap-2"
            >
              <Copy className="w-4 h-4" />
              Copy ID
            </button>
            <Link
              href="/dashboard/transactions"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors flex items-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              View in Dashboard
            </Link>
          </div>
        </div>

        <OrderDetailContent order={order} className="mb-2" />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <div className="space-y-4 sm:space-y-6">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 sm:p-6">
              <h3 className="text-white font-semibold mb-3 sm:mb-4 flex items-center gap-2 text-sm sm:text-base">
                <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
                Informasi Order
              </h3>
              <div className="space-y-3 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-0">
                  <span className="text-white/70 text-sm sm:text-base">Status:</span>
                  <span className={`px-2 sm:px-3 py-1 rounded-lg border text-xs sm:text-sm font-medium flex items-center gap-1 sm:gap-2 w-fit ${getStatusColor(order.status)}`}>
                    {getStatusIcon(order.status)}
                    {getStatusText(order.status)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/70">Payment Method:</span>
                  <span className="text-white">{order.payment_method}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/70">Created:</span>
                  <span className="text-white">{new Date(order.created_at).toLocaleString('id-ID')}</span>
                </div>
                {order.updated_at && (
                  <div className="flex justify-between">
                    <span className="text-white/70">Updated:</span>
                    <span className="text-white">{new Date(order.updated_at).toLocaleString('id-ID')}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 sm:p-6">
              <h3 className="text-white font-semibold mb-3 sm:mb-4 flex items-center gap-2 text-sm sm:text-base">
                <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
                Rincian Harga
              </h3>
              <div className="space-y-3">
                {order.order_items?.map((item, index) => (
                  <div key={index} className="flex justify-between text-sm">
                    <span className="text-white/70">
                      {item.product_name} × {item.quantity}
                    </span>
                    <span className="text-white">{formatCurrency(item.total)}</span>
                  </div>
                ))}

                <div className="border-t border-slate-600 pt-3 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-white/70">Subtotal:</span>
                    <span className="text-white">{formatCurrency(order.subtotal)}</span>
                  </div>
                  {order.admin_fee > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-white/70">Biaya Admin:</span>
                      <span className="text-white">{formatCurrency(order.admin_fee)}</span>
                    </div>
                  )}
                  {order.payment_fee > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-white/70">Biaya Payment Gateway:</span>
                      <span className="text-white">{formatCurrency(order.payment_fee)}</span>
                    </div>
                  )}
                  {order.discount > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-white/70">Diskon:</span>
                      <span className="text-green-400">-{formatCurrency(order.discount)}</span>
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-600 pt-3">
                  <div className="flex justify-between">
                    <span className="text-white font-semibold">Total:</span>
                    <span className="text-white font-bold text-lg">{formatCurrency(order.total_amount)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 sm:p-6">
              <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
                <User className="w-5 h-5" />
                Informasi Customer
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-white/70">Name:</span>
                  <span className="text-white">{order.customer_name}</span>
                </div>
                {order.customer_telegram && (
                  <div className="flex justify-between">
                    <span className="text-white/70">Telegram:</span>
                    <span className="text-white">{order.customer_telegram}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-white/70">User ID:</span>
                  <span className="text-white font-mono text-sm">{String(order.telegram_user_id).slice(-8)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 sm:p-6">
              <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
                <Package className="w-5 h-5" />
                Order Items
              </h3>
              <div className="space-y-3">
                {order.order_items?.map((item, index) => (
                  <div key={index} className="bg-slate-700/50 rounded-lg p-4">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <span className="text-white font-medium">{item.product_name}</span>
                        {item.product_type === 'digital' && (
                          <span className="ml-2 px-2 py-0.5 bg-purple-500/20 text-purple-300 text-xs rounded">Digital</span>
                        )}
                      </div>
                      <span className="text-white font-semibold">{formatCurrency(item.total)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-white/70">Qty: {item.quantity}</span>
                      <span className="text-white/70">@ {formatCurrency(item.price)}</span>
                    </div>
                  </div>
                )) || (
                    <div className="text-center py-4 text-white/50">
                      No order items available
                    </div>
                  )}
              </div>
            </div>

            {hasDigitalProducts && (
              <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-white font-semibold flex items-center gap-2">
                    <Key className="w-5 h-5" />
                    Akun Digital ({order.accounts_count || order.product_accounts?.length})
                  </h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopyAllAccounts}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy All
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAccounts}
                      className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      Export
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {accountsToShow?.map((account, index) => (
                    <div
                      key={account.id}
                      className="bg-slate-700/50 rounded-lg p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-white/50 text-xs w-5">{index + 1}.</span>
                          <span className="text-white text-sm font-mono truncate">{account.email}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-white/50 text-xs w-5"></span>
                          <span className="text-white/70 text-xs font-mono">{account.password}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyAccount(account.email, account.password)}
                        className="p-2 bg-slate-600 hover:bg-slate-500 text-white rounded-lg transition-colors flex-shrink-0"
                        title="Copy akun"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>

                {hasMoreAccounts && (
                  <button
                    type="button"
                    onClick={() => setShowAllAccounts(!showAllAccounts)}
                    className="w-full mt-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded-lg transition-colors flex items-center justify-center gap-2"
                  >
                    {showAllAccounts ? (
                      <>
                        <ChevronUp className="w-4 h-4" />
                        Sembunyikan ({(order.product_accounts?.length || 0) - ACCOUNTS_PREVIEW_LIMIT} lainnya)
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4" />
                        Lihat Semua ({order.product_accounts?.length} akun)
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {order.store_name && (
              <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
                <h3 className="text-white font-semibold mb-4">Store Information</h3>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-white/70">Store:</span>
                    <span className="text-white">{order.store_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/70">Bot:</span>
                    <span className="text-white">{order.bot_name}</span>
                  </div>
                </div>
              </div>
            )}

            {order.notes && (
              <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
                <h3 className="text-white font-semibold mb-4">Notes</h3>
                <p className="text-white/80">{order.notes}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
