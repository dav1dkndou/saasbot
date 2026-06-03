'use client'

import { Clock, User, ShoppingBag, MessageSquare, CheckCircle, AlertCircle } from 'lucide-react'
import type { ComponentType } from 'react'

type ActivityType = 'order' | 'message' | 'alert' | 'system'
type ActivityStatus = 'success' | 'pending' | 'warning' | 'info' | 'neutral'

type ActivityItem = {
  id: string | number
  type: ActivityType
  icon?: ComponentType<{ className?: string }>
  title: string
  description: string
  user: string
  time: string
  status: ActivityStatus
  color?: string
}

type ActivitySummary = {
  orders: number
  messages: number
  alerts: number
  successRate: number
}

interface RecentActivityProps {
  activities?: ActivityItem[]
  summary?: ActivitySummary
}

const DEFAULT_ICON_BY_TYPE: Record<ActivityType, ComponentType<{ className?: string }>> = {
  order: ShoppingBag,
  message: MessageSquare,
  alert: AlertCircle,
  system: CheckCircle,
}

const STATUS_CLASS_BY_STATUS: Record<ActivityStatus, string> = {
  success: 'text-green-400 bg-green-500/20',
  pending: 'text-yellow-400 bg-yellow-500/20',
  warning: 'text-orange-400 bg-orange-500/20',
  info: 'text-blue-400 bg-blue-500/20',
  neutral: 'text-white/60 bg-white/10',
}

const DEFAULT_ACTIVITY_COLOR = 'from-slate-500 to-slate-600'

const calculateSummaryFromActivities = (activities: ActivityItem[]): ActivitySummary => {
  const counts = activities.reduce(
    (accumulator, activity) => {
      if (activity.type === 'order') {
        accumulator.orders += 1
      }

      if (activity.type === 'message') {
        accumulator.messages += 1
      }

      if (activity.type === 'alert') {
        accumulator.alerts += 1
      }

      if (activity.status === 'success') {
        accumulator.successes += 1
      }

      return accumulator
    },
    { orders: 0, messages: 0, alerts: 0, successes: 0 },
  )

  const successRate = activities.length > 0
    ? Math.round((counts.successes / activities.length) * 100)
    : 0

  return {
    orders: counts.orders,
    messages: counts.messages,
    alerts: counts.alerts,
    successRate,
  }
}

export function RecentActivity({ activities = [], summary }: RecentActivityProps) {
  const activitySummary = summary || calculateSummaryFromActivities(activities)

  return (
    <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-xl font-semibold text-white">Recent Activity</h3>
        <button className="text-orange-400 hover:text-orange-300 text-sm font-medium transition-colors">
          View All
        </button>
      </div>

      <div className="space-y-4 max-h-96 overflow-y-auto custom-scrollbar">
        {activities.length === 0 && (
          <div className="p-4 bg-slate-700/30 border border-slate-600/50 rounded-2xl text-white/70 text-sm">
            Belum ada aktivitas terbaru.
          </div>
        )}

        {activities.map((activity) => {
          const Icon = activity.icon || DEFAULT_ICON_BY_TYPE[activity.type]

          return (
            <div
              key={activity.id}
              className="flex items-start gap-4 p-4 bg-slate-700/30 border border-slate-600/50 rounded-2xl hover:bg-slate-600/30 transition-all duration-300 cursor-pointer"
            >
              <div className={`bg-gradient-to-br ${activity.color || DEFAULT_ACTIVITY_COLOR} p-2 rounded-xl flex-shrink-0`}>
                <Icon className="w-4 h-4 text-white" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="text-white font-semibold text-sm truncate">
                    {activity.title}
                  </h4>
                  <div className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_CLASS_BY_STATUS[activity.status]}`}>
                    {activity.status}
                  </div>
                </div>

                <p className="text-white/80 text-sm mb-2 line-clamp-1">
                  {activity.description}
                </p>

                <div className="flex items-center gap-3 text-white/60 text-xs">
                  <div className="flex items-center gap-1">
                    <User className="w-3 h-3" />
                    <span>{activity.user}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{activity.time}</span>
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-4 gap-4 mt-6 pt-6 border-t border-white/10">
        <div className="text-center">
          <div className="text-lg font-bold text-green-400">{activitySummary.orders}</div>
          <div className="text-white/60 text-xs">Orders</div>
        </div>
        <div className="text-center">
          <div className="text-lg font-bold text-blue-400">{activitySummary.messages}</div>
          <div className="text-white/60 text-xs">Messages</div>
        </div>
        <div className="text-center">
          <div className="text-lg font-bold text-yellow-400">{activitySummary.alerts}</div>
          <div className="text-white/60 text-xs">Alerts</div>
        </div>
        <div className="text-center">
          <div className="text-lg font-bold text-purple-400">{activitySummary.successRate}%</div>
          <div className="text-white/60 text-xs">Success</div>
        </div>
      </div>
    </div>
  )
}
