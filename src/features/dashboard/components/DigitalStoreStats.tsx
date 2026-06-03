'use client'

import { useQuery } from '@tanstack/react-query'
import { Package, TrendingUp, ShoppingBag, Users, DollarSign, BarChart3 } from 'lucide-react'
import { formatCurrency, formatNumber } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/auth'

interface StoreStats {
  totalProducts: number
  totalOrders: number
  totalRevenue: number
  totalCustomers: number
  activeProducts: number
  pendingOrders: number
}

type OrderPaymentStatus = 'pending' | 'paid' | 'confirmed' | string

type OrderRow = {
  total_amount: number | string | null
  payment_status: OrderPaymentStatus
}

type StatCard = {
  title: string
  value: string
  subtitle: string
  icon: typeof Package
  iconBg: string
}

const QUERY_STALE_TIME = 5 * 60 * 1000

const DEFAULT_STATS: StoreStats = {
  totalProducts: 0,
  totalOrders: 0,
  totalRevenue: 0,
  totalCustomers: 0,
  activeProducts: 0,
  pendingOrders: 0,
}

const getCountFromSettled = (result: PromiseSettledResult<{ count: number | null }>) => {
  if (result.status !== 'fulfilled') {
    return 0
  }

  return result.value.count || 0
}

const getOrdersFromSettled = (result: PromiseSettledResult<{ data: OrderRow[] | null }>) => {
  if (result.status !== 'fulfilled') {
    return []
  }

  return result.value.data || []
}

const calculateRevenue = (orders: OrderRow[]) => {
  return orders
    .filter(order => order.payment_status === 'paid' || order.payment_status === 'confirmed')
    .reduce((sum, order) => sum + Number(order.total_amount || 0), 0)
}

export function DigitalStoreStats() {
  const { user } = useAuth()
  const supabase = createClientComponentSupabase()

  const { data: stats = DEFAULT_STATS, isLoading: loading } = useQuery<StoreStats>({
    queryKey: ['dashboard', 'store-stats', user?.id],
    enabled: !!user?.id,
    staleTime: QUERY_STALE_TIME,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!user?.id) {
        return DEFAULT_STATS
      }

      const [totalProductsResult, activeProductsResult, ordersResult, customersResult] = await Promise.allSettled([
        supabase.from('products').select('*', { count: 'exact', head: true }).eq('store_id', user.id),
        supabase.from('products').select('*', { count: 'exact', head: true }).eq('store_id', user.id).eq('status', 'active'),
        supabase.from('orders').select('total_amount, payment_status, status, stores!inner(user_id)').eq('stores.user_id', user.id),
        supabase.from('customers').select('*', { count: 'exact', head: true }),
      ])

      const totalProducts = getCountFromSettled(totalProductsResult)
      const activeProducts = getCountFromSettled(activeProductsResult)
      const totalCustomers = getCountFromSettled(customersResult)
      const orders = getOrdersFromSettled(ordersResult as PromiseSettledResult<{ data: OrderRow[] | null }>)
      const totalOrders = orders.length
      const pendingOrders = orders.filter(order => order.payment_status === 'pending').length
      const totalRevenue = calculateRevenue(orders)

      return { totalProducts, activeProducts, totalCustomers, totalOrders, pendingOrders, totalRevenue }
    },
  })

  const safeStats: StoreStats = {
    totalProducts: Number(stats?.totalProducts ?? 0) || 0,
    totalOrders: Number(stats?.totalOrders ?? 0) || 0,
    totalRevenue: Number(stats?.totalRevenue ?? 0) || 0,
    totalCustomers: Number(stats?.totalCustomers ?? 0) || 0,
    activeProducts: Number(stats?.activeProducts ?? 0) || 0,
    pendingOrders: Number(stats?.pendingOrders ?? 0) || 0,
  }

  const statCards: StatCard[] = [
    {
      title: 'Total Produk',
      value: formatNumber(safeStats.totalProducts),
      subtitle: `${safeStats.activeProducts} aktif`,
      icon: Package,
      iconBg: 'bg-blue-500/20'
    },
    {
      title: 'Total Pesanan',
      value: formatNumber(safeStats.totalOrders),
      subtitle: `${safeStats.pendingOrders} pending`,
      icon: ShoppingBag,
      iconBg: 'bg-green-500/20'
    },
    {
      title: 'Total Revenue',
      value: formatCurrency(safeStats.totalRevenue),
      subtitle: 'Dari pesanan selesai',
      icon: DollarSign,
      iconBg: 'bg-purple-500/20'
    },
    {
      title: 'Total Customer',
      value: formatNumber(safeStats.totalCustomers),
      subtitle: 'Unique customers',
      icon: Users,
      iconBg: 'bg-orange-500/20'
    }
  ]

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 lg:gap-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-slate-800/40 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6 animate-pulse">
            <div className="h-6 w-6 sm:h-8 sm:w-8 bg-slate-700 rounded-lg mb-2 sm:mb-3" />
            <div className="h-5 sm:h-6 bg-slate-700 rounded w-2/3 mb-1.5 sm:mb-2" />
            <div className="h-3 sm:h-4 bg-slate-700/50 rounded w-1/2" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400" />
        <h3 className="text-base sm:text-lg font-semibold text-white">Statistik Toko Digital</h3>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 lg:gap-4">
        {statCards.map((card, index) => {
          const Icon = card.icon
          return (
            <div
              key={index}
              className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6 hover:bg-slate-700/40 transition-all duration-300"
            >
              <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                <div className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl ${card.iconBg}`}>
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
              </div>
              <div className="text-base sm:text-xl lg:text-2xl font-bold text-white mb-0.5 sm:mb-1 leading-tight truncate">
                {card.value}
              </div>
              <div className="text-xs sm:text-sm text-white/60 truncate">{card.title}</div>
              <div className="text-[10px] sm:text-xs text-white/40 mt-0.5 sm:mt-1 flex items-center gap-1">
                <TrendingUp className="w-2.5 h-2.5 sm:w-3 sm:h-3 flex-shrink-0" />
                <span className="truncate">{card.subtitle}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
