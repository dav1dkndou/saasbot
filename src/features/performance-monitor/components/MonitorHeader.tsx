import { Activity, TrendingUp } from 'lucide-react'
import { motion } from 'framer-motion'
import type { PerformanceMetrics } from '../types'

interface MonitorHeaderProps {
  metrics: PerformanceMetrics
  isExpanded: boolean
  onToggle: () => void
}

type OverallStatus = 'critical' | 'warning' | 'good'

const HEADER_CONTAINER_CLASS =
  'flex items-center justify-between p-3 cursor-pointer hover:bg-slate-800/50 transition-colors'

const STATUS_COLOR_BY_OVERALL_STATUS: Record<OverallStatus, string> = {
  critical: 'bg-red-400',
  warning: 'bg-yellow-400',
  good: 'bg-green-400',
}

const EXPAND_ICON_TRANSITION = { duration: 0.2 }

function resolveOverallStatus(metrics: PerformanceMetrics): OverallStatus {
  const metricValues = Object.values(metrics)

  if (metricValues.some((metric) => metric.status === 'critical')) {
    return 'critical'
  }

  if (metricValues.some((metric) => metric.status === 'warning')) {
    return 'warning'
  }

  return 'good'
}

export function MonitorHeader({ metrics, isExpanded, onToggle }: MonitorHeaderProps) {
  const overallStatus = resolveOverallStatus(metrics)
  const statusColor = STATUS_COLOR_BY_OVERALL_STATUS[overallStatus]

  return (
    <div className={HEADER_CONTAINER_CLASS} onClick={onToggle}>
      <div className="flex items-center gap-2">
        <Activity className="w-4 h-4 text-blue-400" />
        <span className="text-sm font-medium text-white">Performance</span>
      </div>

      <div className="flex items-center gap-2">
        <div className={`w-2 h-2 rounded-full ${statusColor}`} />

        <motion.div animate={{ rotate: isExpanded ? 180 : 0 }} transition={EXPAND_ICON_TRANSITION}>
          <TrendingUp className="w-4 h-4 text-gray-400" />
        </motion.div>
      </div>
    </div>
  )
}
