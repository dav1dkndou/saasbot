'use client'

import { useState } from 'react'
import {
  Package,
  User,
  CreditCard,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Copy,
  FileText,
  Key,
  ChevronDown,
  ChevronUp,
  Download
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { toast } from 'sonner'

interface OrderItem {
  product_name: string
  quantity: number
  price: number
  total: number
  product_type?: string
}

interface ProductAccount {
  id: string
  email: string
  password: string
  notes?: string
}

interface OrderData {
  id: string
  status: string
  payment_status?: string
  payment_method: string
  total_amount: number
  subtotal: number
  admin_fee: number
  payment_fee: number
  discount: number
  created_at: string
  updated_at?: string
  customer_name: string
  customer_telegram?: string
  telegram_user_id: number
  order_items?: OrderItem[]
  product_accounts?: ProductAccount[]
  accounts_count?: number
  store_name?: string
  bot_name?: string
  notes?: string
  order_id?: string
}

interface OrderDetailContentProps {
  order: OrderData
  className?: string
}

const ACCOUNTS_PREVIEW_LIMIT = 5
const DEFAULT_CLASS_NAME = ''

type StatusConfig = {
  icon: React.ReactNode
  color: string
  label: string
}

const STATUS_CONFIGS: Record<string, StatusConfig> = {
  completed: {
    icon: <CheckCircle className="w-4 h-4 text-green-400" />,
    color: 'bg-green-500/20 text-green-300 border-green-500/30',
    label: 'Selesai',
  },
  delivered: {
    icon: <CheckCircle className="w-4 h-4 text-green-400" />,
    color: 'bg-green-500/20 text-green-300 border-green-500/30',
    label: 'Selesai',
  },
  paid: {
    icon: <CheckCircle className="w-4 h-4 text-green-400" />,
    color: 'bg-green-500/20 text-green-300 border-green-500/30',
    label: 'Dibayar',
  },
  confirmed: {
    icon: <CheckCircle className="w-4 h-4 text-green-400" />,
    color: 'bg-green-500/20 text-green-300 border-green-500/30',
    label: 'Dibayar',
  },
  pending: {
    icon: <Clock className="w-4 h-4 text-yellow-400" />,
    color: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    label: 'Pending',
  },
  failed: {
    icon: <XCircle className="w-4 h-4 text-red-400" />,
    color: 'bg-red-500/20 text-red-300 border-red-500/30',
    label: 'Gagal',
  },
  cancelled: {
    icon: <AlertCircle className="w-4 h-4 text-gray-400" />,
    color: 'bg-gray-500/20 text-gray-300 border-gray-500/30',
    label: 'Dibatalkan',
  },
}

const DEFAULT_STATUS_CONFIG: StatusConfig = {
  icon: <Clock className="w-4 h-4 text-gray-400" />,
  color: 'bg-gray-500/20 text-gray-300 border-gray-500/30',
  label: '',
}

function getStatusConfig(status: string): StatusConfig {
  const config = STATUS_CONFIGS[status] || DEFAULT_STATUS_CONFIG
  if (!config.label) {
    return {
      ...config,
      label: status,
    }
  }

  return config
}

function formatOrderDate(date: string): string {
  return new Date(date).toLocaleString('id-ID')
}

function toAccountCredential(email: string, password: string): string {
  return `${email}:${password}`
}

async function copyToClipboard(text: string): Promise<void> {
  await navigator.clipboard.writeText(text)
}

function downloadTextFile(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function OrderDetailContent({ order, className = DEFAULT_CLASS_NAME }: OrderDetailContentProps) {
  const [showAllAccounts, setShowAllAccounts] = useState(false)
  const statusConfig = getStatusConfig(order.status)

  const handleCopyAccount = async (email: string, password: string) => {
    try {
      await copyToClipboard(toAccountCredential(email, password))
      toast.success('Akun berhasil disalin!')
    } catch (_error) {
      toast.error('Gagal menyalin akun')
    }
  }

  const handleCopyAllAccounts = async () => {
    if (!order.product_accounts?.length) {
      return
    }

    try {
      const allAccounts = order.product_accounts
        .map((account) => toAccountCredential(account.email, account.password))
        .join('\n')
      await copyToClipboard(allAccounts)
      toast.success(`${order.product_accounts.length} akun berhasil disalin!`)
    } catch (_error) {
      toast.error('Gagal menyalin semua akun')
    }
  }

  const handleExportAccounts = () => {
    if (!order.product_accounts?.length) {
      return
    }

    const content = order.product_accounts
      .map((account) => toAccountCredential(account.email, account.password))
      .join('\n')
    const fileName = `order-${order.id.slice(0, 8)}-accounts.txt`
    downloadTextFile(fileName, content)

    toast.success('File berhasil diunduh!')
  }

  const hasDigitalProducts = Boolean(order.product_accounts?.length)
  const accountsToShow = showAllAccounts
    ? order.product_accounts
    : order.product_accounts?.slice(0, ACCOUNTS_PREVIEW_LIMIT)
  const hasMoreAccounts = (order.product_accounts?.length || 0) > ACCOUNTS_PREVIEW_LIMIT

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 ${className}`}>
      <div className="space-y-4 sm:space-y-6">
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 sm:p-6">
          <h3 className="text-white font-semibold mb-3 sm:mb-4 flex items-center gap-2 text-sm sm:text-base">
            <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
            Informasi Order
          </h3>
          <div className="space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-0">
              <span className="text-white/70 text-sm sm:text-base">Status:</span>
              <span className={`px-2 sm:px-3 py-1 rounded-lg border text-xs sm:text-sm font-medium flex items-center gap-1 sm:gap-2 w-fit ${statusConfig.color}`}>
                {statusConfig.icon}
                {statusConfig.label}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/70">Payment:</span>
              <span className="text-white">{order.payment_method}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/70">Tanggal:</span>
              <span className="text-white">{formatOrderDate(order.created_at)}</span>
            </div>
            {order.updated_at && (
              <div className="flex justify-between">
                <span className="text-white/70">Diupdate:</span>
                <span className="text-white">{formatOrderDate(order.updated_at)}</span>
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
                  <span className="text-white/70">Biaya Gateway:</span>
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
              <span className="text-white/70">Nama:</span>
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
                onClick={() => setShowAllAccounts((previousValue) => !previousValue)}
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
              {order.bot_name && (
                <div className="flex justify-between">
                  <span className="text-white/70">Bot:</span>
                  <span className="text-white">{order.bot_name}</span>
                </div>
              )}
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
  )
}
