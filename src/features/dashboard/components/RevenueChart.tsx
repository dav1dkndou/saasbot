'use client'

import { useQuery } from '@tanstack/react-query'
import { TrendingUp, DollarSign } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/auth'

interface RevenueData {
  month: string
  revenue: number
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const REVENUE_MONTH_WINDOW = 6
const PLOT_TOP = 8
const PLOT_BOTTOM = 82

const getLastMonthsPlaceholder = () => {
  const now = new Date()

  return Array.from({ length: REVENUE_MONTH_WINDOW }, (_, index) => {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - (REVENUE_MONTH_WINDOW - 1 - index), 1)

    return {
      month: MONTH_NAMES[monthDate.getMonth()],
      revenue: 0,
    }
  })
}

const getLastMonthsRevenueData = (monthlyMap: Map<string, number>) => {
  const now = new Date()
  const revenueData: RevenueData[] = []

  for (let index = REVENUE_MONTH_WINDOW - 1; index >= 0; index--) {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - index, 1)
    const monthName = MONTH_NAMES[monthDate.getMonth()]
    revenueData.push({
      month: monthName,
      revenue: monthlyMap.get(monthName) || 0,
    })
  }

  return revenueData
}

export function RevenueChart() {
  const { user } = useAuth()
  const supabase = createClientComponentSupabase()

  const { data: chartData, isLoading: loading } = useQuery<{ data: RevenueData[]; totalRevenue: number }>({
    queryKey: ['dashboard', 'revenue-chart', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!user?.id) {
        return { data: [], totalRevenue: 0 }
      }

      try {
        const sixMonthsAgo = new Date()
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - REVENUE_MONTH_WINDOW)

        const { data: orders, error } = await supabase
          .from('orders')
          .select('total_amount, created_at, payment_status, stores!inner(user_id)')
          .eq('stores.user_id', user.id)
          .in('payment_status', ['paid', 'confirmed'])
          .gte('created_at', sixMonthsAgo.toISOString())
          .order('created_at', { ascending: true })

        if (error || !orders || orders.length === 0) {
          return { data: getLastMonthsPlaceholder(), totalRevenue: 0 }
        }

        const monthlyMap = new Map<string, number>()

        orders.forEach((order) => {
          const date = new Date(order.created_at)
          const monthKey = MONTH_NAMES[date.getMonth()]
          const current = monthlyMap.get(monthKey) || 0
          monthlyMap.set(monthKey, current + Number(order.total_amount || 0))
        })

        const revenueData = getLastMonthsRevenueData(monthlyMap)

        return { data: revenueData, totalRevenue: revenueData.reduce((sum, d) => sum + d.revenue, 0) }
      } catch {
        return { data: getLastMonthsPlaceholder(), totalRevenue: 0 }
      }
    },
  })

  const data = (chartData?.data && chartData.data.length > 0) ? chartData.data : getLastMonthsPlaceholder()
  const totalRevenue = chartData?.totalRevenue ?? 0
  const maxRevenue = Math.max(...data.map(d => d.revenue), 1)
  const hasRevenuePoints = data.some((item) => item.revenue > 0)
  const chartWidth = 100
  const chartHeight = 100
  const xStep = data.length > 1 ? chartWidth / (data.length - 1) : chartWidth
  const plotHeight = PLOT_BOTTOM - PLOT_TOP

  const points = data.map((item, index) => {
    const x = index * xStep
    const y = PLOT_BOTTOM - ((item.revenue / maxRevenue) * plotHeight)
    return { x, y: Number.isFinite(y) ? y : chartHeight }
  })

  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')

  const areaPath = points.length > 0
    ? `${linePath} L ${points[points.length - 1].x} ${chartHeight} L ${points[0].x} ${chartHeight} Z`
    : ''

  if (loading) {
    return (
      <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl lg:rounded-3xl p-4 sm:p-5 lg:p-6 animate-pulse">
        <div className="h-5 sm:h-6 bg-slate-700 rounded w-1/3 mb-3 sm:mb-4" />
        <div className="h-36 sm:h-44 lg:h-48 bg-slate-700/50 rounded" />
      </div>
    )
  }

  return (
    <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl lg:rounded-3xl p-4 sm:p-5 lg:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 mb-4 sm:mb-6">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-green-500/20">
            <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-green-400" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base lg:text-lg font-semibold text-white">Revenue Trend</h3>
            <p className="text-white/50 text-[11px] sm:text-xs lg:text-sm">6 bulan terakhir</p>
          </div>
        </div>
        <div className="text-left sm:text-right ml-9 sm:ml-0">
          <div className="text-white/50 text-[10px] sm:text-xs">Total</div>
          <div className="text-white font-bold text-sm sm:text-base flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
            <span className="truncate">{formatCurrency(totalRevenue)}</span>
          </div>
        </div>
      </div>

      <div className="relative h-36 sm:h-44 lg:h-48">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {[20, 40, 60, 80].map((y) => (
            <line key={y} x1="0" y1={y} x2="100" y2={y} className="stroke-white/10" strokeWidth="0.4" />
          ))}

          {areaPath ? (
            <path d={areaPath} className="fill-emerald-500/20" />
          ) : null}

          {linePath ? (
            <path
              d={linePath}
              fill="none"
              className="stroke-emerald-400"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </svg>

        {hasRevenuePoints ? (
          <div className="absolute inset-0 pointer-events-none">
            {points.map((point, index) => {
              if (data[index].revenue <= 0) {
                return null
              }

              return (
                <div
                  key={`${data[index].month}-${index}`}
                  className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-emerald-300 shadow-[0_0_0_2px_rgba(16,185,129,0.25)]"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                />
              )
            })}
          </div>
        ) : null}

        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between pt-2">
          {data.map((item, index) => (
            <span key={`${item.month}-${index}`} className="text-white/50 text-[10px] sm:text-xs">
              {item.month}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
