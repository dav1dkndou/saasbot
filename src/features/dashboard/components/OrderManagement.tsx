'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  ShoppingBag,
  Search,
  Filter,
  Eye,
  CheckCircle,
  Clock,
  XCircle,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/auth'

type PaymentStatus = 'paid' | 'confirmed' | 'completed' | 'pending' | 'failed' | 'cancelled' | string

type RawCustomer = {
  first_name?: string | null
  last_name?: string | null
  username?: string | null
}

type RawOrder = {
  id: string
  total_amount: number | string | null
  payment_status: PaymentStatus
  status: string
  payment_method: string | null
  created_at: string
  telegram_user_id: string | number | null
  customers?: RawCustomer | RawCustomer[] | null
  order_items?: Array<{ id: string }> | null
}

interface Order {
  id: string
  customer_name: string
  total_amount: number
  payment_status: string
  status: string
  payment_method: string
  created_at: string
  items_count: number
}

interface OrderManagementProps {
  className?: string
  onViewOrder?: (orderId: string) => void
}

const ITEMS_PER_PAGE = 10
const DEFAULT_ORDER_PAYMENT_METHOD = 'QRIS'
const STATUS_FILTER_ALL = 'all'

const STATUS_ICON_MAP = {
  paid: <CheckCircle className="w-4 h-4 text-green-400" />,
  confirmed: <CheckCircle className="w-4 h-4 text-green-400" />,
  completed: <CheckCircle className="w-4 h-4 text-green-400" />,
  pending: <Clock className="w-4 h-4 text-yellow-400" />,
  failed: <XCircle className="w-4 h-4 text-red-400" />,
  cancelled: <AlertCircle className="w-4 h-4 text-gray-400" />
} as const

const DEFAULT_STATUS_ICON = <Clock className="w-4 h-4 text-gray-400" />

const STATUS_COLOR_MAP = {
  paid: 'bg-green-500/20 text-green-400 border-green-500/30',
  confirmed: 'bg-green-500/20 text-green-400 border-green-500/30',
  completed: 'bg-green-500/20 text-green-400 border-green-500/30',
  pending: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  failed: 'bg-red-500/20 text-red-400 border-red-500/30',
  cancelled: 'bg-gray-500/20 text-gray-400 border-gray-500/30'
} as const

const DEFAULT_STATUS_COLOR = 'bg-gray-500/20 text-gray-400 border-gray-500/30'

const STATUS_TEXT_MAP = {
  paid: 'Dibayar',
  confirmed: 'Dibayar',
  completed: 'Selesai',
  pending: 'Pending',
  failed: 'Gagal',
  cancelled: 'Dibatalkan'
} as const

const normalizeCustomer = (customer: RawOrder['customers']): RawCustomer | null => {
  if (!customer) {
    return null
  }

  return Array.isArray(customer) ? (customer[0] ?? null) : customer
}

const getCustomerName = (order: RawOrder) => {
  const customer = normalizeCustomer(order.customers)
  if (customer?.first_name) {
    return `${customer.first_name} ${customer.last_name || ''}`.trim()
  }

  if (customer?.username) {
    return customer.username
  }

  return `User ${String(order.telegram_user_id || '').slice(-4)}`
}

const mapOrder = (order: RawOrder): Order => {
  return {
    id: order.id,
    customer_name: getCustomerName(order),
    total_amount: Number(order.total_amount || 0),
    payment_status: order.payment_status,
    status: order.status,
    payment_method: order.payment_method || DEFAULT_ORDER_PAYMENT_METHOD,
    created_at: order.created_at,
    items_count: order.order_items?.length || 0
  }
}

export function OrderManagement({ className = '', onViewOrder }: OrderManagementProps) {
  const { user } = useAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState(STATUS_FILTER_ALL)
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const supabase = createClientComponentSupabase()

  const fetchOrders = useCallback(async () => {
    if (!user?.id) return

    try {
      setLoading(true)

      let query = supabase
        .from('orders')
        .select(`
          id,
          total_amount,
          payment_status,
          status,
          payment_method,
          created_at,
          telegram_user_id,
          customers (first_name, last_name, username),
          order_items (id),
          stores!inner (user_id)
        `, { count: 'exact' })
        .eq('stores.user_id', user.id)
        .order('created_at', { ascending: false })

      if (statusFilter !== STATUS_FILTER_ALL) {
        query = query.eq('payment_status', statusFilter)
      }

      if (searchTerm) {
        query = query.or(`id.ilike.%${searchTerm}%`)
      }

      const from = (currentPage - 1) * ITEMS_PER_PAGE
      const to = from + ITEMS_PER_PAGE - 1
      query = query.range(from, to)

      const { data, count, error } = await query

      if (error) throw error

      const formattedOrders: Order[] = ((data || []) as RawOrder[]).map(mapOrder)

      setOrders(formattedOrders)
      setTotalPages(Math.ceil((count || 0) / ITEMS_PER_PAGE))
    } catch {
      setOrders([])
      setTotalPages(1)
    } finally {
      setLoading(false)
    }
  }, [supabase, user?.id, statusFilter, searchTerm, currentPage])

  useEffect(() => {
    fetchOrders()
  }, [fetchOrders])

  const getStatusIcon = (status: string) => {
    return STATUS_ICON_MAP[status as keyof typeof STATUS_ICON_MAP] || DEFAULT_STATUS_ICON
  }

  const getStatusColor = (status: string) => {
    return STATUS_COLOR_MAP[status as keyof typeof STATUS_COLOR_MAP] || DEFAULT_STATUS_COLOR
  }

  const getStatusText = (status: string) => {
    return STATUS_TEXT_MAP[status as keyof typeof STATUS_TEXT_MAP] || status
  }

  return (
    <div className={`bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl sm:rounded-3xl ${className}`}>
      <div className="p-4 sm:p-6 border-b border-slate-700/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-blue-400" />
            <h3 className="text-lg font-semibold text-white">Manajemen Pesanan</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchOrders}
              disabled={loading}
              className="p-2 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 text-white/70 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 mt-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
            <input
              type="text"
              placeholder="Cari order ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder:text-white/40 text-sm focus:outline-none focus:border-blue-500/50"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-white/40" />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="bg-slate-700/50 border border-slate-600/50 rounded-xl text-white text-sm px-3 py-2 focus:outline-none focus:border-blue-500/50"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Pending</option>
              <option value="paid">Dibayar</option>
              <option value="failed">Gagal</option>
              <option value="cancelled">Dibatalkan</option>
            </select>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <RefreshCw className="w-6 h-6 text-blue-400 animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-12 text-white/50">
            <ShoppingBag className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Belum ada pesanan</p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order.id}
                className="flex items-center justify-between p-3 sm:p-4 bg-slate-700/30 border border-slate-600/30 rounded-xl hover:bg-slate-600/30 transition-all cursor-pointer"
                onClick={() => onViewOrder?.(order.id)}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className={`p-2 rounded-lg ${getStatusColor(order.payment_status)}`}>
                    {getStatusIcon(order.payment_status)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-white text-sm truncate">{order.customer_name}</p>
                    <div className="flex items-center gap-2 text-xs text-white/50">
                      <span>{new Date(order.created_at).toLocaleDateString('id-ID')}</span>
                      <span>•</span>
                      <span>{order.items_count} item</span>
                      <span>•</span>
                      <span className={`px-1.5 py-0.5 rounded ${getStatusColor(order.payment_status)}`}>
                        {getStatusText(order.payment_status)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-right flex items-center gap-3">
                  <div className="font-bold text-white text-sm">
                    {formatCurrency(order.total_amount)}
                  </div>
                  <Eye className="w-4 h-4 text-white/40" />
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-700/50">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700/50 text-white/70 text-sm disabled:opacity-30 hover:bg-slate-600/50 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <span className="text-white/50 text-sm">
              Hal. {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700/50 text-white/70 text-sm disabled:opacity-30 hover:bg-slate-600/50 transition-colors"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
