export type PositionType = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
export type StatusType = 'good' | 'warning' | 'critical'

export interface MemoryMetrics {
  used: number
  total: number
  percentage: number
  status: StatusType
}

export interface NetworkMetrics {
  activeRequests: number
  queuedRequests: number
  cachedEntries: number
  status: StatusType
}

export interface DatabaseMetrics {
  cachedQueries: number
  cacheHitRate: number
  status: StatusType
}

export interface SessionMetrics {
  isValid: boolean
  lastCheck: number
  status: StatusType
}

export interface PerformanceMetrics {
  memory: MemoryMetrics
  network: NetworkMetrics
  database: DatabaseMetrics
  session: SessionMetrics
}

export interface PerformanceMonitorProps {
  isVisible?: boolean
  onToggle?: () => void
  position?: PositionType
}
