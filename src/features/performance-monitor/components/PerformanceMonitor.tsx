'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { usePerformanceMetrics } from '../hooks/usePerformanceMetrics'
import { MonitorHeader } from './MonitorHeader'
import { MemoryMetricCard } from './MemoryMetricCard'
import { NetworkMetricCard } from './NetworkMetricCard'
import { DatabaseMetricCard } from './DatabaseMetricCard'
import { MonitorActions } from './MonitorActions'
import { getPositionClasses } from '../lib/statusHelpers'
import type { PerformanceMonitorProps } from '../types'

const METRICS_REFRESH_INTERVAL_MS = 5000
const CONTAINER_BASE_CLASS = 'fixed z-[9999] pointer-events-auto'
const PANEL_CLASS = 'bg-slate-900/95 backdrop-blur-sm border border-slate-700/50 rounded-xl shadow-2xl'
const CONTENT_CLASS = 'p-3 pt-0 space-y-3'

const MONITOR_ANIMATION = {
  initial: { opacity: 0, scale: 0.8 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.8 },
} as const

const EXPAND_COLLAPSE_ANIMATION = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: 0.2 },
} as const

function getContainerClassName(position: PerformanceMonitorProps['position']): string {
  const resolvedPosition = position || 'bottom-right'
  return `${CONTAINER_BASE_CLASS} ${getPositionClasses(resolvedPosition)}`
}

export function PerformanceMonitor({
  isVisible = false,
  onToggle,
  position = 'bottom-right'
}: PerformanceMonitorProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const { metrics, updateMetrics, clearCache } = usePerformanceMetrics()

  const handleToggle = () => {
    setIsExpanded((previousValue) => !previousValue)
    onToggle?.()
  }

  useEffect(() => {
    if (!isVisible) {
      return
    }

    updateMetrics()
    const interval = setInterval(updateMetrics, METRICS_REFRESH_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [isVisible, updateMetrics])

  if (!isVisible || !metrics) {
    return null
  }

  const containerClassName = getContainerClassName(position)

  return (
    <motion.div
      initial={MONITOR_ANIMATION.initial}
      animate={MONITOR_ANIMATION.animate}
      exit={MONITOR_ANIMATION.exit}
      className={containerClassName}
    >
      <div className={PANEL_CLASS}>
        <MonitorHeader
          metrics={metrics}
          isExpanded={isExpanded}
          onToggle={handleToggle}
        />

        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={EXPAND_COLLAPSE_ANIMATION.initial}
              animate={EXPAND_COLLAPSE_ANIMATION.animate}
              exit={EXPAND_COLLAPSE_ANIMATION.exit}
              transition={EXPAND_COLLAPSE_ANIMATION.transition}
              className="overflow-hidden"
            >
              <div className={CONTENT_CLASS}>
                <MemoryMetricCard metrics={metrics.memory} />
                <NetworkMetricCard metrics={metrics.network} />
                <DatabaseMetricCard metrics={metrics.database} />
                <MonitorActions
                  onClearCache={clearCache}
                  onRefresh={updateMetrics}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
