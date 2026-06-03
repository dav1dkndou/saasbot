'use client'
import { type ChangeEvent, useMemo, useState } from 'react'
import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS,
  type ChartOptions,
  type TooltipItem,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend
} from 'chart.js'

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend)

type ChartPoint = { x: string; y: number }
type ChartSource = 'orders_30d' | 'daily_stats_30d' | 'orders_180d' | 'bot_usage_30d' | 'no_data'
type ChartRange = 'daily' | 'weekly' | 'monthly'
type ChartKey = 'revenue' | 'orders' | 'botUsage'

const DATE_LOCALE = 'id-ID'
const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat(DATE_LOCALE, { day: '2-digit', month: 'short' })
const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'short', year: 'numeric' })
const RANGE_OPTIONS: Array<{ value: ChartRange; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' }
]

const SOURCE_LABELS: Record<ChartSource, string> = {
  orders_30d: 'Source: orders (30 hari)',
  daily_stats_30d: 'Source: daily_stats (30 hari)',
  orders_180d: 'Source: orders fallback (180 hari)',
  bot_usage_30d: 'Source: bot_usage (30 hari)',
  no_data: 'Source: data tidak tersedia'
}

const CHART_COLORS: Record<ChartKey, string> = {
  revenue: '#22c55e',
  orders: '#60a5fa',
  botUsage: '#f97316'
}

type OverviewChartsProps = {
  revenue: ChartPoint[]
  orders: ChartPoint[]
  botUsage: ChartPoint[]
  chartSources: {
    revenue: ChartSource
    orders: ChartSource
    botUsage: ChartSource
  }
}

type OverviewChartCard = {
  key: ChartKey
  title: string
  lineLabel: string
  points: ChartPoint[]
  source: ChartSource
}

function getWeekStart(date: Date): Date {
  const weekStart = new Date(date)
  const day = weekStart.getDay()
  const diff = day === 0 ? -6 : 1 - day
  weekStart.setDate(weekStart.getDate() + diff)
  weekStart.setHours(0, 0, 0, 0)
  return weekStart
}

function aggregatePoints(points: ChartPoint[], range: ChartRange): ChartPoint[] {
  if (range === 'daily') {
    return points
  }

  const grouped = new Map<string, number>()

  points.forEach(point => {
    const date = new Date(`${point.x}T00:00:00`)
    const keyDate = range === 'weekly' ? getWeekStart(date) : new Date(date.getFullYear(), date.getMonth(), 1)
    const key = keyDate.toISOString().slice(0, 10)
    grouped.set(key, (grouped.get(key) || 0) + point.y)
  })

  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([x, y]) => ({ x, y }))
}

function formatLabel(key: string, range: 'daily' | 'weekly' | 'monthly'): string {
  const date = new Date(`${key}T00:00:00`)

  if (range === 'daily') {
    return DAY_MONTH_FORMATTER.format(date)
  }

  if (range === 'weekly') {
    const start = DAY_MONTH_FORMATTER.format(date)
    return `Minggu ${start}`
  }

  return MONTH_YEAR_FORMATTER.format(date)
}

function sourceLabel(source: ChartSource): string {
  return SOURCE_LABELS[source]
}

export function OverviewCharts({ revenue, orders, botUsage, chartSources }: OverviewChartsProps) {
  const [range, setRange] = useState<ChartRange>('daily')

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx: TooltipItem<'line'>) => {
            const value = typeof ctx.raw === 'number' ? ctx.raw : Number(ctx.raw ?? 0)
            return `${ctx.dataset.label || 'Value'}: ${value.toLocaleString('id-ID')}`
          }
        }
      }
    },
    scales: {
      x: {
        ticks: {
          color: 'rgba(148, 163, 184, 0.9)',
          maxRotation: 45,
          minRotation: 45
        },
        grid: {
          color: 'rgba(51, 65, 85, 0.4)'
        }
      },
      y: {
        beginAtZero: true,
        ticks: {
          color: 'rgba(148, 163, 184, 0.9)',
          callback: (value: number | string) => Number(value).toLocaleString('id-ID')
        },
        grid: {
          color: 'rgba(51, 65, 85, 0.4)'
        }
      }
    }
  }

  const rangedData = useMemo(
    () => ({
      revenue: aggregatePoints(revenue, range),
      orders: aggregatePoints(orders, range),
      botUsage: aggregatePoints(botUsage, range)
    }),
    [revenue, orders, botUsage, range]
  )

  const createLineData = (label: string, points: ChartPoint[], color: string) => ({
    labels: points.map(p => formatLabel(p.x, range)),
    datasets: [
      {
        label,
        data: points.map(p => p.y),
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        pointRadius: 2,
        pointHoverRadius: 4,
        tension: 0.35,
        fill: false
      }
    ]
  })

  const cards: OverviewChartCard[] = [
    {
      key: 'revenue',
      title: 'Revenue Over Time',
      lineLabel: 'Revenue',
      points: rangedData.revenue,
      source: chartSources.revenue
    },
    {
      key: 'orders',
      title: 'Orders Over Time',
      lineLabel: 'Orders',
      points: rangedData.orders,
      source: chartSources.orders
    },
    {
      key: 'botUsage',
      title: 'Bot Usage Over Time',
      lineLabel: 'Bot Usage',
      points: rangedData.botUsage,
      source: chartSources.botUsage
    }
  ]

  const handleRangeChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const nextRange = event.target.value as ChartRange
    setRange(nextRange)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-white/80 text-sm">
        <label className="sr-only" htmlFor="rangeSel">Range</label>
        <select
          id="rangeSel"
          value={range}
          onChange={handleRangeChange}
          className="rounded bg-slate-900/70 border border-slate-700 px-2 py-1 text-white"
        >
          {RANGE_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {cards.map(card => (
          <div key={card.key} className="bg-slate-800/60 border border-slate-700/40 rounded-2xl p-4 text-white">
            <div className="text-white/70 text-sm mb-2">{card.title}</div>
            <div className="text-[11px] text-slate-400 mb-2">{sourceLabel(card.source)}</div>
            <div className="h-44 sm:h-52">
              <Line options={options} data={createLineData(card.lineLabel, card.points, CHART_COLORS[card.key])} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

