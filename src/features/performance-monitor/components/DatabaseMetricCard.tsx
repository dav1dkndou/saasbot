import { Database } from 'lucide-react'
import { getStatusColor, getStatusIcon } from '../lib/statusHelpers'
import type { DatabaseMetrics } from '../types'

interface DatabaseMetricCardProps {
  metrics: DatabaseMetrics
}

const CARD_BASE_CLASS = 'p-3 rounded-lg border'
const METRIC_WRAPPER_CLASS = 'flex justify-between text-xs'
const METRIC_ITEM_CLASS = 'text-center'
const METRIC_VALUE_CLASS = 'text-white font-medium'
const METRIC_LABEL_CLASS = 'text-gray-400'

function formatHitRate(value: number): string {
  return `${value.toFixed(1)}%`
}

export function DatabaseMetricCard({ metrics }: DatabaseMetricCardProps) {
  const cardClassName = `${CARD_BASE_CLASS} ${getStatusColor(metrics.status)}`

  return (
    <div className={cardClassName}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-green-400" />
          <span className="text-sm font-medium text-white">Database</span>
        </div>
        {getStatusIcon(metrics.status)}
      </div>

      <div className={METRIC_WRAPPER_CLASS}>
        <div className={METRIC_ITEM_CLASS}>
          <div className={METRIC_VALUE_CLASS}>{metrics.cachedQueries}</div>
          <div className={METRIC_LABEL_CLASS}>Cached Queries</div>
        </div>
        <div className={METRIC_ITEM_CLASS}>
          <div className={METRIC_VALUE_CLASS}>{formatHitRate(metrics.cacheHitRate)}</div>
          <div className={METRIC_LABEL_CLASS}>Hit Rate</div>
        </div>
      </div>
    </div>
  )
}
