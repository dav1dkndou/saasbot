'use client';

import { useCallback, useState } from 'react';
import { useMemoryOptimizer } from '@/hooks/useMemoryOptimizer';
import { requestOptimizer } from '@/lib/request-optimizer';
import type { PerformanceMetrics, StatusType } from '../types';

type MemoryStats = {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  percentage: number;
};

type DatabaseCacheStats = {
  totalEntries: number;
};

type ClientDbOptimizer = {
  getCacheStats: () => DatabaseCacheStats;
  clearCache: () => void;
};

const BYTES_PER_MEGABYTE = 1024 * 1024;
const MEMORY_WARNING_THRESHOLD = 60;
const MEMORY_CRITICAL_THRESHOLD = 80;
const NETWORK_ACTIVE_WARNING_THRESHOLD = 10;
const NETWORK_QUEUED_CRITICAL_THRESHOLD = 5;

const clientDbOptimizer: ClientDbOptimizer = {
  getCacheStats: () => ({ totalEntries: 0 }),
  clearCache: () => { },
};

function getMemoryStatus(percentage: number): StatusType {
  if (percentage > MEMORY_CRITICAL_THRESHOLD) {
    return 'critical';
  }

  if (percentage > MEMORY_WARNING_THRESHOLD) {
    return 'warning';
  }

  return 'good';
}

function getNetworkStatus(activeRequests: number, queuedRequests: number): StatusType {
  if (queuedRequests > NETWORK_QUEUED_CRITICAL_THRESHOLD) {
    return 'critical';
  }

  if (activeRequests > NETWORK_ACTIVE_WARNING_THRESHOLD) {
    return 'warning';
  }

  return 'good';
}

function toMegabytes(bytes: number): number {
  return bytes / BYTES_PER_MEGABYTE;
}

function buildMetrics(memoryData: MemoryStats | null): PerformanceMetrics {
  const networkStats = requestOptimizer.getStats();
  const dbStats = clientDbOptimizer.getCacheStats();

  const memoryUsed = memoryData ? toMegabytes(memoryData.usedJSHeapSize) : 0;
  const memoryTotal = memoryData ? toMegabytes(memoryData.totalJSHeapSize) : 0;
  const memoryPercentage = memoryData ? memoryData.percentage : 0;

  return {
    memory: {
      used: memoryUsed,
      total: memoryTotal,
      percentage: memoryPercentage,
      status: getMemoryStatus(memoryPercentage),
    },
    network: {
      activeRequests: networkStats.activeRequests,
      queuedRequests: networkStats.queuedRequests,
      cachedEntries: networkStats.cachedEntries,
      status: getNetworkStatus(networkStats.activeRequests, networkStats.queuedRequests),
    },
    database: {
      cachedQueries: dbStats.totalEntries,
      cacheHitRate: 0,
      status: 'good',
    },
    session: {
      isValid: true,
      lastCheck: Date.now(),
      status: 'good',
    },
  };
}

function logMetricsError(error: unknown): void {
  console.error('[PerformanceMonitor] Error updating metrics:', error);
}

export function usePerformanceMetrics() {
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const { getMemoryStats } = useMemoryOptimizer();

  const updateMetrics = useCallback(() => {
    try {
      const memoryData = (getMemoryStats() || null) as MemoryStats | null;
      const nextMetrics = buildMetrics(memoryData);
      setMetrics(nextMetrics);
    } catch (error) {
      logMetricsError(error);
    }
  }, [getMemoryStats]);

  const clearCache = useCallback(() => {
    requestOptimizer.clearCache();
    clientDbOptimizer.clearCache();
    updateMetrics();
  }, [updateMetrics]);

  return {
    metrics,
    updateMetrics,
    clearCache,
  };
}
