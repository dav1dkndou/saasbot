'use client'

import { useEffect, useRef, useCallback } from 'react'

interface MemoryOptimizerConfig {
    enablePerformanceMonitoring?: boolean
    enableMemoryCleanup?: boolean
    cleanupInterval?: number
    maxMemoryThreshold?: number
}

interface MemoryStats {
    usedJSHeapSize: number
    totalJSHeapSize: number
    jsHeapSizeLimit: number
    percentage: number
}

type PerformanceWithMemory = Performance & {
    memory?: {
        usedJSHeapSize: number
        totalJSHeapSize: number
        jsHeapSizeLimit: number
    }
}

type WindowWithGC = Window & {
    gc?: () => void
    __CACHE__?: unknown
}

const MINUTES_TO_MS = 60 * 1000
const PERFORMANCE_CHECK_INTERVAL_MS = 60 * 1000
const CLEANUP_TRIGGER_PERCENTAGE = 80
const MONITOR_TRIGGER_PERCENTAGE = 70

function isBrowser(): boolean {
    return typeof window !== 'undefined'
}

function getPerformanceMemory(): PerformanceWithMemory['memory'] | null {
    if (!isBrowser() || !('performance' in window)) {
        return null
    }

    const perf = performance as PerformanceWithMemory
    return perf.memory || null
}

function bytesToMB(bytes: number): number {
    return bytes / (1024 * 1024)
}

export function useMemoryOptimizer(config: MemoryOptimizerConfig = {}) {
    const {
        enablePerformanceMonitoring = true,
        enableMemoryCleanup = true,
        cleanupInterval = 30,
        maxMemoryThreshold = 100
    } = config

    const cleanupIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const performanceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const memoryStatsRef = useRef<MemoryStats | null>(null)

    const getMemoryStats = useCallback((): MemoryStats | null => {
        const memory = getPerformanceMemory()
        if (!memory) return null

        const stats: MemoryStats = {
            usedJSHeapSize: memory.usedJSHeapSize,
            totalJSHeapSize: memory.totalJSHeapSize,
            jsHeapSizeLimit: memory.jsHeapSizeLimit,
            percentage: memory.jsHeapSizeLimit > 0 ? (memory.usedJSHeapSize / memory.jsHeapSizeLimit) * 100 : 0
        }

        memoryStatsRef.current = stats
        return stats
    }, [])

    const forceGarbageCollection = useCallback(() => {
        if (!isBrowser()) return

        const globalWindow = window as WindowWithGC
        if (!globalWindow.gc) return

        try {
            globalWindow.gc()
        } catch {
        }
    }, [])

    const cleanupBrowserStorage = useCallback(() => {
        if (!isBrowser()) return

        try {
            const keysToRemove: string[] = []

            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i)
                if (!key) continue

                const shouldRemove =
                    key.includes('temp-') ||
                    key.includes('cache-') ||
                    key.includes('old-') ||
                    (key.startsWith('sb-') && !localStorage.getItem(key))

                if (shouldRemove) {
                    keysToRemove.push(key)
                }
            }

            keysToRemove.forEach((key) => {
                localStorage.removeItem(key)
            })

            sessionStorage.clear()
        } catch {
        }
    }, [])

    const performMemoryCleanup = useCallback(() => {
        const stats = getMemoryStats()
        if (!stats) return

        const usedMB = bytesToMB(stats.usedJSHeapSize)
        const shouldCleanupByPercentage = stats.percentage > CLEANUP_TRIGGER_PERCENTAGE
        const shouldCleanupByThreshold = usedMB > maxMemoryThreshold

        if (!shouldCleanupByPercentage && !shouldCleanupByThreshold) {
            return
        }

        cleanupBrowserStorage()
        forceGarbageCollection()

        if (isBrowser()) {
            const globalWindow = window as WindowWithGC
            if (globalWindow.__CACHE__) {
                globalWindow.__CACHE__ = {}
            }
        }
    }, [getMemoryStats, cleanupBrowserStorage, forceGarbageCollection, maxMemoryThreshold])

    const monitorPerformance = useCallback(() => {
        if (!enablePerformanceMonitoring) return

        const stats = getMemoryStats()
        if (!stats) return

        if (stats.percentage > MONITOR_TRIGGER_PERCENTAGE || bytesToMB(stats.usedJSHeapSize) > maxMemoryThreshold) {
            performMemoryCleanup()
        }
    }, [enablePerformanceMonitoring, getMemoryStats, performMemoryCleanup, maxMemoryThreshold])

    useEffect(() => {
        if (enableMemoryCleanup) {
            cleanupIntervalRef.current = setInterval(() => {
                performMemoryCleanup()
            }, cleanupInterval * MINUTES_TO_MS)
        }

        if (enablePerformanceMonitoring) {
            performanceIntervalRef.current = setInterval(() => {
                monitorPerformance()
            }, PERFORMANCE_CHECK_INTERVAL_MS)
        }

        return () => {
            if (cleanupIntervalRef.current) {
                clearInterval(cleanupIntervalRef.current)
            }
            if (performanceIntervalRef.current) {
                clearInterval(performanceIntervalRef.current)
            }
        }
    }, [enableMemoryCleanup, enablePerformanceMonitoring, cleanupInterval, performMemoryCleanup, monitorPerformance])

    useEffect(() => {
        return () => {
            performMemoryCleanup()
        }
    }, [performMemoryCleanup])

    return {
        memoryStats: memoryStatsRef.current,
        getMemoryStats,
        performMemoryCleanup,
        forceGarbageCollection,
        cleanupBrowserStorage
    }
}
