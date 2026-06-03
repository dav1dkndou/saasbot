import { Globe } from 'lucide-react'
import { getStatusColor, getStatusIcon } from '../lib/statusHelpers'
import type { NetworkMetrics } from '../types'

interface NetworkMetricCardProps {
  metrics: NetworkMetrics
}

type MetricItem = {
  label: string
  value: number
}

const CARD_BASE_CLASS = 'p-3 rounded-lg border'
const METRICS_GRID_CLASS = 'grid grid-cols-3 gap-2 text-xs'
const METRIC_ITEM_CLASS = 'text-center'
const METRIC_VALUE_CLASS = 'text-white font-medium'
const METRIC_LABEL_CLASS = 'text-gray-400'

function createMetricItems(metrics: NetworkMetrics): MetricItem[] {
  return [
    { label: 'Active', value: metrics.activeRequests },
    { label: 'Queued', value: metrics.queuedRequests },
    { label: 'Cached', value: metrics.cachedEntries },
  ]
}

export function NetworkMetricCard({ metrics }: NetworkMetricCardProps) {
  const cardClassName = `${CARD_BASE_CLASS} ${getStatusColor(metrics.status)}`
  const metricItems = createMetricItems(metrics)

  return (
    <div className={cardClassName}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-medium text-white">Network</span>
        </div>
        {getStatusIcon(metrics.status)}
      </div>

      <div className={METRICS_GRID_CLASS}>
        {metricItems.map((item) => (
          <div key={item.label} className={METRIC_ITEM_CLASS}>
            <div className={METRIC_VALUE_CLASS}>{item.value}</div>
            <div className={METRIC_LABEL_CLASS}>{item.label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
