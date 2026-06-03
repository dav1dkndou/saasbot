'use client'

import {
  User,
  Phone,
  Mail,
  Clock,
  Crown,
  DollarSign,
  ShoppingBag,
  Star,
  X,
  MessageCircle,
  MapPin,
  CreditCard,
  TrendingUp
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { ResponsiveModal } from '@/components/ResponsiveModal'

type CustomerStatus = 'active' | 'blocked' | 'inactive'

interface Customer {
  id: string
  bot_id: string
  telegram_id: string
  telegram_user_id: string
  username?: string
  first_name: string
  last_name?: string
  full_name: string
  phone?: string
  email?: string
  language_code: string
  total_orders: number
  total_spent: number
  last_interaction: string
  status: CustomerStatus
  notes?: string
  block_reason?: string
  created_at: string
  updated_at: string
  balance?: number
  averageOrderValue: number
  firstOrderDate?: string
  lastOrderDate?: string
  favoriteProducts: string[]
}

interface CustomerDetailModalProps {
  customer: Customer | null
  isOpen: boolean
  onClose: () => void
  onSendMessage?: (customer: Customer) => void
  onEditCustomer?: (customer: Customer) => void
  balanceData?: { balance: number; total_spent: number }
  loadingBalance?: boolean
}

type StatusMeta = {
  badgeClassName: string
  label: string
}

const VIP_THRESHOLD = 500000

const STATUS_META: Record<CustomerStatus, StatusMeta> = {
  active: {
    badgeClassName: 'bg-green-500/20 text-green-400 border-green-500/30',
    label: 'Aktif',
  },
  blocked: {
    badgeClassName: 'bg-red-500/20 text-red-400 border-red-500/30',
    label: 'Diblokir',
  },
  inactive: {
    badgeClassName: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
    label: 'Tidak Aktif',
  },
}

const formatDateTime = (value?: string) => {
  if (!value) {
    return '-'
  }

  return new Date(value).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatDate = (value: string) => new Date(value).toLocaleDateString('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function CustomerDetailModal({
  customer,
  isOpen,
  onClose,
  onSendMessage,
  onEditCustomer,
  balanceData,
  loadingBalance = false,
}: CustomerDetailModalProps) {
  if (!customer) {
    return null
  }

  const statusMeta = STATUS_META[customer.status]
  const isVIP = customer.total_spent > VIP_THRESHOLD

  return (
    <ResponsiveModal isOpen={isOpen} onClose={onClose} title="Detail Customer">
      <div className="space-y-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-2xl font-bold">
              {customer.first_name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-white">{customer.full_name}</h3>
                {isVIP && <Crown className="w-4 h-4 text-yellow-400" />}
              </div>
              {customer.username && (
                <p className="text-white/60 text-sm">@{customer.username}</p>
              )}
              <div className="flex items-center gap-2 mt-1">
                <span className={`px-2 py-0.5 rounded-full text-xs border ${statusMeta.badgeClassName}`}>
                  {statusMeta.label}
                </span>
                {isVIP && (
                  <span className="px-2 py-0.5 rounded-full text-xs bg-yellow-500/20 text-yellow-400 border border-yellow-500/30">
                    VIP
                  </span>
                )}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-700 rounded-lg transition-colors">
            <X className="w-5 h-5 text-white/60" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-700/30 rounded-xl p-3 text-center">
            <ShoppingBag className="w-5 h-5 text-blue-400 mx-auto mb-1" />
            <div className="text-white font-bold text-lg">{customer.total_orders}</div>
            <div className="text-white/50 text-xs">Total Order</div>
          </div>
          <div className="bg-slate-700/30 rounded-xl p-3 text-center">
            <DollarSign className="w-5 h-5 text-green-400 mx-auto mb-1" />
            <div className="text-white font-bold text-sm">{formatCurrency(customer.total_spent)}</div>
            <div className="text-white/50 text-xs">Total Belanja</div>
          </div>
          <div className="bg-slate-700/30 rounded-xl p-3 text-center">
            <TrendingUp className="w-5 h-5 text-purple-400 mx-auto mb-1" />
            <div className="text-white font-bold text-sm">{formatCurrency(customer.averageOrderValue)}</div>
            <div className="text-white/50 text-xs">Rata-rata</div>
          </div>
          <div className="bg-slate-700/30 rounded-xl p-3 text-center">
            <CreditCard className="w-5 h-5 text-orange-400 mx-auto mb-1" />
            <div className="text-white font-bold text-sm">
              {loadingBalance ? (
                <span className="animate-pulse">...</span>
              ) : (
                formatCurrency(balanceData?.balance || customer.balance || 0)
              )}
            </div>
            <div className="text-white/50 text-xs">Saldo</div>
          </div>
        </div>

        <div className="bg-slate-700/30 rounded-xl p-4 space-y-3">
          <h4 className="text-white font-semibold text-sm mb-3">Informasi Kontak</h4>
          <div className="space-y-2">
            <div className="flex items-center gap-3 text-sm">
              <User className="w-4 h-4 text-white/40 flex-shrink-0" />
              <span className="text-white/70">Telegram ID:</span>
              <span className="text-white font-mono">{customer.telegram_id}</span>
            </div>
            {customer.phone && (
              <div className="flex items-center gap-3 text-sm">
                <Phone className="w-4 h-4 text-white/40 flex-shrink-0" />
                <span className="text-white/70">Phone:</span>
                <span className="text-white">{customer.phone}</span>
              </div>
            )}
            {customer.email && (
              <div className="flex items-center gap-3 text-sm">
                <Mail className="w-4 h-4 text-white/40 flex-shrink-0" />
                <span className="text-white/70">Email:</span>
                <span className="text-white">{customer.email}</span>
              </div>
            )}
            <div className="flex items-center gap-3 text-sm">
              <MapPin className="w-4 h-4 text-white/40 flex-shrink-0" />
              <span className="text-white/70">Bahasa:</span>
              <span className="text-white">{customer.language_code?.toUpperCase() || 'ID'}</span>
            </div>
          </div>
        </div>

        <div className="bg-slate-700/30 rounded-xl p-4 space-y-3">
          <h4 className="text-white font-semibold text-sm mb-3">Aktivitas</h4>
          <div className="space-y-2">
            <div className="flex items-center gap-3 text-sm">
              <Clock className="w-4 h-4 text-white/40 flex-shrink-0" />
              <span className="text-white/70">Terakhir aktif:</span>
              <span className="text-white">
                {formatDateTime(customer.last_interaction)}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Clock className="w-4 h-4 text-white/40 flex-shrink-0" />
              <span className="text-white/70">Bergabung:</span>
              <span className="text-white">
                {formatDate(customer.created_at)}
              </span>
            </div>
          </div>
        </div>

        {customer.favoriteProducts.length > 0 && (
          <div className="bg-slate-700/30 rounded-xl p-4">
            <h4 className="text-white font-semibold text-sm mb-3 flex items-center gap-2">
              <Star className="w-4 h-4 text-yellow-400" />
              Produk Favorit
            </h4>
            <div className="flex flex-wrap gap-2">
              {customer.favoriteProducts.map((product, index) => (
                <span
                  key={`${product}-${index}`}
                  className="px-3 py-1 bg-slate-600/50 border border-slate-500/30 rounded-full text-white text-xs"
                >
                  {product}
                </span>
              ))}
            </div>
          </div>
        )}

        {customer.notes && (
          <div className="bg-slate-700/30 rounded-xl p-4">
            <h4 className="text-white font-semibold text-sm mb-2">Catatan</h4>
            <p className="text-white/70 text-sm">{customer.notes}</p>
          </div>
        )}

        {customer.status === 'blocked' && customer.block_reason && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4">
            <h4 className="text-red-400 font-semibold text-sm mb-2">Alasan Diblokir</h4>
            <p className="text-red-300/70 text-sm">{customer.block_reason}</p>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          {onSendMessage && (
            <button
              onClick={() => onSendMessage(customer)}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors text-sm font-medium"
            >
              <MessageCircle className="w-4 h-4" />
              Kirim Pesan
            </button>
          )}
          {onEditCustomer && (
            <button
              onClick={() => onEditCustomer(customer)}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-600 hover:bg-slate-500 text-white rounded-xl transition-colors text-sm font-medium"
            >
              Edit
            </button>
          )}
        </div>
      </div>
    </ResponsiveModal>
  )
}
