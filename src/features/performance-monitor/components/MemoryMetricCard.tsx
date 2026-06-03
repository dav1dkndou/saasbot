import { MemoryStick } from 'lucide-react'
import { getStatusIcon, getStatusColor, getMemoryBarColor } from '../lib/statusHelpers'
import type { MemoryMetrics } from '../types'

interface MemoryMetricCardProps {
  metrics: MemoryMetrics
}

const CARD_BASE_CLASS = 'p-3 rounded-lg border'
const USAGE_ROW_CLASS = 'flex justify-between text-xs text-gray-300'
const PROGRESS_TRACK_CLASS = 'w-full bg-slate-700 rounded-full h-1.5'
const PROGRESS_FILL_BASE_CLASS = 'h-1.5 rounded-full transition-all duration-300'

function formatMegabytes(value: number): string {
  return `${value.toFixed(1)} MB`
}

function formatPercentage(value: number): string {
  return `${value.toFixed(1)}%`
}

function getProgressWidth(percentage: number): string {
  return `${Math.min(percentage, 100)}%`
}

export function MemoryMetricCard({ metrics }: MemoryMetricCardProps) {
  const cardClassName = `${CARD_BASE_CLASS} ${getStatusColor(metrics.status)}`
  const progressFillClassName = `${PROGRESS_FILL_BASE_CLASS} ${getMemoryBarColor(metrics.status)}`

  return (
    <div className={cardClassName}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <MemoryStick className="w-4 h-4 text-purple-400" />
          <span className="text-sm font-medium text-white">Memory</span>
        </div>
        {getStatusIcon(metrics.status)}
      </div>

      <div className="space-y-1">
        <div className={USAGE_ROW_CLASS}>
          <span>{formatMegabytes(metrics.used)}</span>
          <span>{formatPercentage(metrics.percentage)}</span>
        </div>
        <div className={PROGRESS_TRACK_CLASS}>
          <div
            className={progressFillClassName}
            style={{ width: getProgressWidth(metrics.percentage) }}
          />
        </div>
      </div>
    </div>
  )
}
