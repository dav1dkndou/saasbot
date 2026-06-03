'use client'

import { useMemo, memo } from 'react'
import type { ComponentType } from 'react'
import { TrendingUp, TrendingDown, ShoppingBag, Users, Bot, DollarSign } from 'lucide-react'
import { formatCurrency, formatNumber } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/auth'
import { useQuery } from '@tanstack/react-query'

const StatCardSkeleton = memo(() => (
  <div className="rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white shadow-lg border-0 bg-gradient-to-br from-gray-400/20 to-gray-600/30 animate-pulse">
    <div className="h-6 w-6 sm:h-8 sm:w-8 bg-white/30 rounded mb-3 sm:mb-4" />
    <div className="space-y-2">
      <div className="h-6 sm:h-8 bg-white/30 rounded w-3/4" />
      <div className="h-3 sm:h-4 bg-white/20 rounded w-1/2" />
      <div className="h-3 bg-white/10 rounded w-1/3" />
    </div>
  </div>
))
StatCardSkeleton.displayName = 'StatCardSkeleton'

type OrderPaidRow = {
  total_amount: number | string
  payment_status: string
}

type OrderCustomerRow = {
  telegram_user_id: number | null
  created_at: string
}

type DailyStatsRow = {
  messages_sent: number | string
  messages_received: number | string
  date: string
}

type StatsTrend = 'up' | 'down'

type StatDisplay = {
  title: string
  value: string | number
  change: string
  trend: StatsTrend
  description: string
  icon: ComponentType<{ className?: string }>
  bgGradient: string
}

type StatsData = {
  totalRevenue: number
  totalOrders: number
  activeCustomers: number
  botResponseRate: number
  revenueChangePct: number
  ordersChangePct: number
  customersChangePct: number
  responseRateChangePct: number
}

const percentageDelta = (current: number, previous: number) => {
  if (previous === 0) {
    if (current === 0) return 0
    return 100
  }
  return ((current - previous) / previous) * 100
}

const formatDelta = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`

const StatCard = memo<{
  stat: StatDisplay
  index: number
}>(({ stat, index }) => {
  const Icon = stat.icon

  return (
    <div
      className={`${stat.bgGradient} rounded-xl sm:rounded-2xl lg:rounded-3xl p-3 sm:p-4 lg:p-6 text-white shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-[1.02] sm:hover:scale-105 border-0`}
      style={{
        animationDelay: `${index * 0.1}s`,
        opacity: 0,
        animation: 'fadeInUp 0.5s ease-out forwards',
      }}
    >
      <div className="flex items-center justify-between mb-2 sm:mb-3 lg:mb-4">
        <Icon className="w-5 h-5 sm:w-6 sm:h-6 lg:w-8 lg:h-8 text-white/90" />
        <div className={`flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 lg:px-3 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold bg-white/20 text-white`}>
          {stat.trend === 'up' ? <TrendingUp className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> : <TrendingDown className="w-2.5 h-2.5 sm:w-3 sm:h-3" />}
          <span>{stat.change}</span>
        </div>
      </div>

      <div className="space-y-0.5 sm:space-y-1">
        <p className="text-base sm:text-xl lg:text-2xl xl:text-3xl font-bold text-white leading-tight">
          {typeof stat.value === 'number'
            ? stat.title === 'Total Revenue'
              ? formatCurrency(stat.value)
              : formatNumber(stat.value)
            : stat.value}
        </p>
        <h3 className="text-white/90 text-[11px] sm:text-xs lg:text-sm font-medium">
          {stat.title}
        </h3>
        <p className="text-white/60 text-[10px] sm:text-xs">
          {stat.description}
        </p>
      </div>
    </div>
  )
})
StatCard.displayName = 'StatCard'

function useStatsData() {
  const supabase = createClientComponentSupabase()
  const { user } = useAuth()

  const defaultStats: StatsData = {
    totalRevenue: 0,
    totalOrders: 0,
    activeCustomers: 0,
    botResponseRate: 0,
    revenueChangePct: 0,
    ordersChangePct: 0,
    customersChangePct: 0,
    responseRateChangePct: 0,
  }

  const { data: stats = defaultStats, isLoading: loading, error: queryError } = useQuery<StatsData>({
    queryKey: ['dashboard', 'stats', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!user?.id) return defaultStats

      const userId = user.id

      const [userStoresResult, userBotsResult] = await Promise.all([
        supabase
          .from('stores')
          .select('id')
          .eq('user_id', userId),
        supabase
          .from('bots')
          .select('id')
          .eq('user_id', userId),
      ])

      if (userStoresResult.error) {
        console.error('[StatsCards] Failed to fetch user stores:', userStoresResult.error.message)
        return defaultStats
      }

      const storeIds = userStoresResult.data?.map(store => store.id) || []
      const botIds = userBotsResult.data?.map(bot => bot.id) || []

      if (storeIds.length === 0) {
        return defaultStats
      }

      const now = new Date()
      const currentFromDate = new Date(now)
      currentFromDate.setDate(currentFromDate.getDate() - 30)
      const previousFromDate = new Date(currentFromDate)
      previousFromDate.setDate(previousFromDate.getDate() - 30)
      const currentFromDateStr = currentFromDate.toISOString().slice(0, 10)
      const previousFromDateStr = previousFromDate.toISOString().slice(0, 10)

      const [
        revenueResult,
        ordersCountResult,
        customersResult,
        botsStatsResult,
        revenueHistoryResult,
        ordersHistoryResult,
        customersHistoryResult,
        botsHistoryResult,
      ] = await Promise.allSettled([
        supabase
          .from('orders')
          .select('total_amount, payment_status')
          .in('store_id', storeIds)
          .eq('payment_status', 'paid'),
        supabase
          .from('orders')
          .select('*', { count: 'exact', head: true })
          .in('store_id', storeIds),
        supabase
          .from('orders')
          .select('telegram_user_id, created_at')
          .in('store_id', storeIds)
          .gte('created_at', currentFromDate.toISOString()),
        botIds.length > 0
          ? supabase
            .from('daily_stats')
            .select('messages_sent, messages_received, date')
            .in('bot_id', botIds)
            .gte('date', currentFromDateStr)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from('orders')
          .select('total_amount, created_at')
          .in('store_id', storeIds)
          .eq('payment_status', 'paid')
          .gte('created_at', previousFromDate.toISOString())
          .lt('created_at', now.toISOString()),
        supabase
          .from('orders')
          .select('created_at')
          .in('store_id', storeIds)
          .gte('created_at', previousFromDate.toISOString())
          .lt('created_at', now.toISOString()),
        supabase
          .from('orders')
          .select('telegram_user_id, created_at')
          .in('store_id', storeIds)
          .gte('created_at', previousFromDate.toISOString())
          .lt('created_at', now.toISOString()),
        botIds.length > 0
          ? supabase
            .from('daily_stats')
            .select('messages_sent, messages_received, date')
            .in('bot_id', botIds)
            .gte('date', previousFromDateStr)
            .lt('date', now.toISOString().slice(0, 10))
          : Promise.resolve({ data: [], error: null }),
      ])

      let revenueSum = 0
      let ordersCount = 0
      let activeCustomers = 0
      let botResponseRate = 0
      let revenueChangePct = 0
      let ordersChangePct = 0
      let customersChangePct = 0
      let responseRateChangePct = 0

      if (revenueResult.status === 'fulfilled' && revenueResult.value.data) {
        const revData = revenueResult.value.data as OrderPaidRow[]
        revenueSum = revData.reduce((sum: number, r: OrderPaidRow) => sum + Number(r.total_amount ?? 0), 0)
      }

      if (ordersCountResult.status === 'fulfilled') {
        ordersCount = ordersCountResult.value.count || 0
      }

      if (customersResult.status === 'fulfilled' && customersResult.value.data) {
        const ids = new Set<string>()
        const customersData = customersResult.value.data as OrderCustomerRow[]
        customersData.forEach((row: OrderCustomerRow) => {
          const tg = row.telegram_user_id ? String(row.telegram_user_id).trim() : ''
          if (tg) ids.add(`tg:${tg}`)
        })
        activeCustomers = ids.size
      }

      if (botsStatsResult.status === 'fulfilled' && botsStatsResult.value.data) {
        const dsData = botsStatsResult.value.data as DailyStatsRow[]
        const agg = dsData.reduce(
          (acc: { sent: number; recv: number }, r: DailyStatsRow) => {
            acc.sent += Number(r.messages_sent ?? 0)
            acc.recv += Number(r.messages_received ?? 0)
            return acc
          },
          { sent: 0, recv: 0 }
        )
        botResponseRate = agg.recv > 0 ? Math.min(100, (agg.sent / agg.recv) * 100) : 0
      }

      if (revenueHistoryResult.status === 'fulfilled' && revenueHistoryResult.value.data) {
        const history = revenueHistoryResult.value.data as Array<{ total_amount: number | string; created_at: string }>
        const currentRevenue = history
          .filter(item => new Date(item.created_at) >= currentFromDate)
          .reduce((sum, item) => sum + Number(item.total_amount ?? 0), 0)
        const previousRevenue = history
          .filter(item => {
            const d = new Date(item.created_at)
            return d >= previousFromDate && d < currentFromDate
          })
          .reduce((sum, item) => sum + Number(item.total_amount ?? 0), 0)
        revenueChangePct = percentageDelta(currentRevenue, previousRevenue)
      }

      if (ordersHistoryResult.status === 'fulfilled' && ordersHistoryResult.value.data) {
        const history = ordersHistoryResult.value.data as Array<{ created_at: string }>
        const currentOrders = history.filter(item => new Date(item.created_at) >= currentFromDate).length
        const previousOrders = history.filter(item => {
          const d = new Date(item.created_at)
          return d >= previousFromDate && d < currentFromDate
        }).length
        ordersChangePct = percentageDelta(currentOrders, previousOrders)
      }

      if (customersHistoryResult.status === 'fulfilled' && customersHistoryResult.value.data) {
        const history = customersHistoryResult.value.data as Array<{ telegram_user_id: number | null; created_at: string }>
        const currentIds = new Set<string>()
        const previousIds = new Set<string>()

        history.forEach(row => {
          const tg = row.telegram_user_id ? String(row.telegram_user_id).trim() : ''
          if (!tg) return
          const d = new Date(row.created_at)
          if (d >= currentFromDate) currentIds.add(`tg:${tg}`)
          else if (d >= previousFromDate && d < currentFromDate) previousIds.add(`tg:${tg}`)
        })

        customersChangePct = percentageDelta(currentIds.size, previousIds.size)
      }

      if (botsHistoryResult.status === 'fulfilled' && botsHistoryResult.value.data) {
        const history = botsHistoryResult.value.data as Array<{ messages_sent: number | string; messages_received: number | string; date: string }>

        const currentAgg = history.reduce((acc, row) => {
          const d = new Date(row.date)
          if (d >= currentFromDate) {
            acc.sent += Number(row.messages_sent ?? 0)
            acc.recv += Number(row.messages_received ?? 0)
          }
          return acc
        }, { sent: 0, recv: 0 })

        const previousAgg = history.reduce((acc, row) => {
          const d = new Date(row.date)
          if (d >= previousFromDate && d < currentFromDate) {
            acc.sent += Number(row.messages_sent ?? 0)
            acc.recv += Number(row.messages_received ?? 0)
          }
          return acc
        }, { sent: 0, recv: 0 })

        const currentRate = currentAgg.recv > 0 ? Math.min(100, (currentAgg.sent / currentAgg.recv) * 100) : 0
        const previousRate = previousAgg.recv > 0 ? Math.min(100, (previousAgg.sent / previousAgg.recv) * 100) : 0
        responseRateChangePct = percentageDelta(currentRate, previousRate)
      }

      return {
        totalRevenue: revenueSum,
        totalOrders: ordersCount,
        activeCustomers: activeCustomers,
        botResponseRate: botResponseRate,
        revenueChangePct,
        ordersChangePct,
        customersChangePct,
        responseRateChangePct,
      }
    },
  })

  const error = queryError ? (queryError instanceof Error ? queryError.message : String(queryError)) : null

  return { loading, error, stats }
}

export function StatsCards() {
  const { loading, error, stats } = useStatsData()

  const statsDisplay = useMemo<StatDisplay[]>(() => ([
    {
      title: 'Total Revenue',
      value: stats.totalRevenue,
      change: formatDelta(stats.revenueChangePct),
      trend: stats.revenueChangePct >= 0 ? 'up' as const : 'down' as const,
      description: 'vs bulan lalu',
      icon: DollarSign,
      bgGradient: 'bg-gradient-to-br from-green-500/90 to-green-600/90',
    },
    {
      title: ' Total Orders',
      value: stats.totalOrders,
      change: formatDelta(stats.ordersChangePct),
      trend: stats.ordersChangePct >= 0 ? 'up' as const : 'down' as const,
      description: 'pesanan total',
      icon: ShoppingBag,
      bgGradient: 'bg-gradient-to-br from-blue-500/90 to-blue-600/90',
    },
    {
      title: 'Active Customers',
      value: stats.activeCustomers,
      change: formatDelta(stats.customersChangePct),
      trend: stats.customersChangePct >= 0 ? 'up' as const : 'down' as const,
      description: '30 hari terakhir',
      icon: Users,
      bgGradient: 'bg-gradient-to-br from-pink-500/90 to-pink-600/90',
    },
    {
      title: 'Bot Response Rate',
      value: `${stats.botResponseRate.toFixed(1)}%`,
      change: formatDelta(stats.responseRateChangePct),
      trend: stats.responseRateChangePct >= 0 ? 'up' as const : 'down' as const,
      description: 'rata-rata 30 hari',
      icon: Bot,
      bgGradient: 'bg-gradient-to-br from-orange-500/90 to-orange-600/90',
    },
  ]), [stats])

  if (error) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="bg-red-500/90 rounded-3xl p-6 text-white shadow-lg border-0 col-span-1 md:col-span-2 lg:col-span-4">
          <h3 className="font-semibold mb-2">Gagal memuat statistik</h3>
          <p className="text-sm opacity-90">{error}</p>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
        {[0, 1, 2, 3].map((i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
    )
  }

  return (
    <>
      <style jsx>{`
        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(30px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
        {statsDisplay.map((stat, index) => (
          <StatCard key={`${stat.title}-${index}`} stat={stat} index={index} />
        ))}
      </div>
    </>
  )
}
