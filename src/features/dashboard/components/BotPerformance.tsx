'use client'

import { Bot, Activity, MessageSquare, CheckCircle } from 'lucide-react'

type BotStatus = 'active' | 'maintenance' | 'inactive'

type BotPerformanceItem = {
  id?: string
  name: string
  status: BotStatus
  responseRate: number
  totalMessages: number
  successfulOrders: number
  uptime: string
  color?: string
}

interface BotPerformanceProps {
  bots?: BotPerformanceItem[]
}

type StatusMeta = {
  dotClassName: string
  labelClassName: string
  label: string
}

const DEFAULT_BOT_GRADIENT = 'from-slate-500 to-slate-600'
const STATUS_META: Record<BotStatus, StatusMeta> = {
  active: {
    dotClassName: 'bg-green-400',
    labelClassName: 'text-green-400',
    label: 'Online'
  },
  maintenance: {
    dotClassName: 'bg-yellow-400',
    labelClassName: 'text-yellow-400',
    label: 'Maintenance'
  },
  inactive: {
    dotClassName: 'bg-red-400',
    labelClassName: 'text-red-400',
    label: 'Offline'
  }
}

const METRICS = [
  { key: 'totalMessages', label: 'Messages', icon: MessageSquare, iconClassName: 'text-blue-400' },
  { key: 'successfulOrders', label: 'Orders', icon: CheckCircle, iconClassName: 'text-green-400' },
  { key: 'uptime', label: 'Uptime', icon: Activity, iconClassName: 'text-purple-400' }
] as const

const clampRate = (value: number) => {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.max(0, Math.min(100, value))
}

export function BotPerformance({ bots = [] }: BotPerformanceProps) {
  return (
    <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 sm:mb-6 gap-3 sm:gap-0">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-white mb-1 sm:mb-2">Bot Performance</h3>
          <p className="text-white/70 text-xs sm:text-sm">
            Monitoring performa semua bot Telegram aktif
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
          <span className="text-green-400 text-xs sm:text-sm font-medium">Live</span>
        </div>
      </div>

      <div className="space-y-3 sm:space-y-4">
        {bots.length === 0 && (
          <div className="bg-slate-700/30 border border-slate-600/50 rounded-2xl p-4 text-white/70 text-sm">
            Belum ada data performa bot.
          </div>
        )}

        {bots.map((bot, index) => (
          (() => {
            const statusMeta = STATUS_META[bot.status]
            const gradientClassName = bot.color || DEFAULT_BOT_GRADIENT
            const responseRate = clampRate(bot.responseRate)

            return (
              <div
                key={bot.id || `${bot.name}-${index}`}
                className="bg-slate-700/30 border border-slate-600/50 rounded-2xl p-3 sm:p-4 hover:bg-slate-600/30 transition-all duration-300"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3 gap-2 sm:gap-0">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className={`bg-gradient-to-br ${gradientClassName} p-1.5 sm:p-2 rounded-xl`}>
                      <Bot className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
                    </div>
                    <div>
                      <h4 className="text-white font-semibold text-xs sm:text-sm">{bot.name}</h4>
                      <div className="flex items-center gap-1 sm:gap-2">
                        <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${statusMeta.dotClassName}`} />
                        <span className={`text-xs font-medium ${statusMeta.labelClassName}`}>{statusMeta.label}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="text-white font-bold text-sm sm:text-base">{responseRate}%</div>
                    <div className="text-white/60 text-xs">Response Rate</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 mb-3">
                  {METRICS.map(metric => {
                    const MetricIcon = metric.icon
                    const value = bot[metric.key]

                    return (
                      <div key={`${bot.id || bot.name}-${metric.key}`} className="flex items-center gap-2">
                        <MetricIcon className={`w-3 h-3 ${metric.iconClassName}`} />
                        <div>
                          <div className="text-white text-xs sm:text-sm font-semibold">{value}</div>
                          <div className="text-white/60 text-xs">{metric.label}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="w-full bg-slate-600/30 rounded-full h-2 overflow-hidden">
                  <div
                    className={`bg-gradient-to-r ${gradientClassName} h-2 rounded-full transition-all duration-1000`}
                    style={{ width: `${responseRate}%` }}
                  />
                </div>
              </div>
            )
          })()
        ))}
      </div>
    </div>
  )
}
