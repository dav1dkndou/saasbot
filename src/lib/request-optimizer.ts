'use client'

import { logger } from './logger'

type PendingRequest = {
    promise: Promise<Response>
    timestamp: number
    abortController: AbortController
}

type CachedResponse = {
    data: unknown
    expiresAt: number
}

type RequestQueueItem = {
    resolve: () => void
    reject: (reason?: unknown) => void
}

interface RequestOptimizerConfig {
    enableDeduplication?: boolean
    enableCaching?: boolean
    defaultCacheTTL?: number
    requestTimeout?: number
    maxConcurrentRequests?: number
    enableRetry?: boolean
    maxRetries?: number
    retryDelay?: number
}

type ResolvedRequestOptimizerConfig = {
    enableDeduplication: boolean
    enableCaching: boolean
    defaultCacheTTL: number
    requestTimeout: number
    maxConcurrentRequests: number
    enableRetry: boolean
    maxRetries: number
    retryDelay: number
}

type FetchOptimizerOptions = {
    cacheTTL?: number
    skipCache?: boolean
    skipDeduplication?: boolean
    priority?: 'high' | 'normal' | 'low'
}

type BatchFetchRequest = {
    url: string
    options?: RequestInit
    optimizerOptions?: FetchOptimizerOptions
}

type RequestOptimizerStats = {
    activeRequests: number
    queuedRequests: number
    cachedEntries: number
    pendingRequests: number
}

const DEFAULT_CONFIG: ResolvedRequestOptimizerConfig = {
    enableDeduplication: true,
    enableCaching: true,
    defaultCacheTTL: 300,
    requestTimeout: 30000,
    maxConcurrentRequests: 6,
    enableRetry: true,
    maxRetries: 3,
    retryDelay: 1000
}

const CACHE_CLEANUP_INTERVAL_MS = 5 * 60 * 1000
const PENDING_REQUEST_TIMEOUT_MS = 60 * 1000
const DEFAULT_HTTP_METHOD = 'GET'
const CACHE_MISS = Symbol('CACHE_MISS')

function resolveConfig(config: RequestOptimizerConfig): ResolvedRequestOptimizerConfig {
    return {
        ...DEFAULT_CONFIG,
        ...config
    }
}

function normalizeMethod(method?: string): string {
    return (method || DEFAULT_HTTP_METHOD).toUpperCase()
}

function serializeRequestBody(body: RequestInit['body']): string {
    if (body === undefined || body === null) {
        return ''
    }

    if (typeof body === 'string') {
        return body
    }

    try {
        return JSON.stringify(body)
    } catch {
        return String(body)
    }
}

function serializeHeaders(headers?: HeadersInit): string {
    if (!headers) {
        return ''
    }

    const resolvedHeaders = headers instanceof Headers ? headers : new Headers(headers)
    const normalized = Array.from(resolvedHeaders.entries()).sort(([a], [b]) => a.localeCompare(b))

    return JSON.stringify(normalized)
}

function toResponseData(data: unknown): string {
    if (typeof data === 'string') {
        return data
    }

    if (data === undefined) {
        return ''
    }

    return JSON.stringify(data)
}

function buildCacheHitResponse(data: unknown): Response {
    return new Response(toResponseData(data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
    })
}

export class RequestOptimizer {
    private pendingRequests = new Map<string, PendingRequest>()
    private requestCache = new Map<string, CachedResponse>()
    private activeRequests = 0
    private requestQueue: RequestQueueItem[] = []
    private readonly config: ResolvedRequestOptimizerConfig

    constructor(config: RequestOptimizerConfig = {}) {
        this.config = resolveConfig(config)

        if (typeof window !== 'undefined') {
            setInterval(() => {
                this.cleanupExpiredCache()
            }, CACHE_CLEANUP_INTERVAL_MS)
        }
    }

    private generateCacheKey(url: string, options: RequestInit = {}): string {
        const method = normalizeMethod(options.method)
        const body = serializeRequestBody(options.body)
        const headers = serializeHeaders(options.headers)
        return `${method}:${url}:${headers}:${body}`
    }

    private createCacheEntry(data: unknown, ttlInSeconds?: number): CachedResponse {
        const ttl = typeof ttlInSeconds === 'number' && ttlInSeconds > 0
            ? ttlInSeconds
            : this.config.defaultCacheTTL

        return {
            data,
            expiresAt: Date.now() + ttl * 1000
        }
    }

    private isCacheValid(cacheKey: string): boolean {
        const cached = this.requestCache.get(cacheKey)
        if (!cached) {
            return false
        }

        return Date.now() < cached.expiresAt
    }

    private getFromCache(cacheKey: string): unknown | typeof CACHE_MISS {
        if (!this.config.enableCaching) {
            return CACHE_MISS
        }

        const cached = this.requestCache.get(cacheKey)
        if (!cached) {
            return CACHE_MISS
        }

        if (this.isCacheValid(cacheKey)) {
            return cached.data
        }

        this.requestCache.delete(cacheKey)
        return CACHE_MISS
    }

    private setCache(cacheKey: string, data: unknown, ttl?: number): void {
        if (!this.config.enableCaching) {
            return
        }

        this.requestCache.set(cacheKey, this.createCacheEntry(data, ttl))
    }

    private async acquireSlot(): Promise<void> {
        if (this.activeRequests < this.config.maxConcurrentRequests) {
            this.activeRequests++
            return
        }

        await new Promise<void>((resolve, reject) => {
            this.requestQueue.push({
                resolve: () => {
                    this.activeRequests++
                    resolve()
                },
                reject
            })
        })
    }

    private releaseSlot(): void {
        this.activeRequests = Math.max(0, this.activeRequests - 1)

        const next = this.requestQueue.shift()
        if (next) {
            next.resolve()
        }
    }

    private bridgeAbortSignals(sourceSignal: AbortSignal | null | undefined, targetController: AbortController): void {
        if (!sourceSignal) {
            return
        }

        if (sourceSignal.aborted) {
            targetController.abort()
            return
        }

        sourceSignal.addEventListener('abort', () => {
            targetController.abort()
        }, { once: true })
    }

    private shouldUseCache(method: string, optimizerOptions: FetchOptimizerOptions): boolean {
        return this.config.enableCaching && method === DEFAULT_HTTP_METHOD && !optimizerOptions.skipCache
    }

    private shouldDeduplicate(optimizerOptions: FetchOptimizerOptions): boolean {
        return this.config.enableDeduplication && !optimizerOptions.skipDeduplication
    }

    private toAxiosHeaders(headers?: HeadersInit): Record<string, string> | undefined {
        if (!headers) {
            return undefined
        }

        return Object.fromEntries(new Headers(headers).entries())
    }

    private createResponse(axiosResponse: {
        data: unknown
        status: number
        statusText: string
        headers: HeadersInit
    }): Response {
        return new Response(toResponseData(axiosResponse.data), {
            status: axiosResponse.status,
            statusText: axiosResponse.statusText,
            headers: new Headers(axiosResponse.headers)
        })
    }

    private async executeRequest(url: string, options: RequestInit, attempt = 1): Promise<Response> {
        const { apiInstance } = await import('@/lib/axios')
        const abortController = new AbortController()

        this.bridgeAbortSignals(options.signal, abortController)

        const timeoutId = setTimeout(() => {
            abortController.abort()
        }, this.config.requestTimeout)

        try {
            const axiosResponse = await apiInstance.request({
                url,
                method: normalizeMethod(options.method),
                headers: this.toAxiosHeaders(options.headers),
                data: options.body,
                signal: abortController.signal
            })

            return this.createResponse({
                data: axiosResponse.data,
                status: axiosResponse.status,
                statusText: axiosResponse.statusText,
                headers: axiosResponse.headers as HeadersInit
            })
        } catch (error) {
            if (this.config.enableRetry && attempt < this.config.maxRetries) {
                logger.warn(`[RequestOptimizer] Request error (attempt ${attempt}), retrying...`, error)

                const delay = this.config.retryDelay * Math.pow(2, attempt - 1)
                await new Promise((resolve) => setTimeout(resolve, delay))

                return this.executeRequest(url, options, attempt + 1)
            }

            throw error
        } finally {
            clearTimeout(timeoutId)
        }
    }

    public async fetch(
        url: string,
        options: RequestInit = {},
        optimizerOptions: FetchOptimizerOptions = {}
    ): Promise<Response> {
        const cacheKey = this.generateCacheKey(url, options)
        const method = normalizeMethod(options.method)
        const shouldUseCache = this.shouldUseCache(method, optimizerOptions)
        const shouldDeduplicate = this.shouldDeduplicate(optimizerOptions)

        if (shouldUseCache) {
            const cachedData = this.getFromCache(cacheKey)
            if (cachedData !== CACHE_MISS) {
                return buildCacheHitResponse(cachedData)
            }
        }

        if (shouldDeduplicate) {
            const pending = this.pendingRequests.get(cacheKey)
            if (pending) {
                return pending.promise
            }
        }

        await this.acquireSlot()

        const abortController = new AbortController()
        this.bridgeAbortSignals(options.signal, abortController)

        const requestPromise = (async () => {
            try {
                const response = await this.executeRequest(url, {
                    ...options,
                    signal: abortController.signal
                })

                if (shouldUseCache && response.ok) {
                    try {
                        const responseClone = response.clone()
                        const data = await responseClone.json()
                        this.setCache(cacheKey, data, optimizerOptions.cacheTTL)
                    } catch {
                    }
                }

                return response
            } catch (error) {
                logger.error(`[RequestOptimizer] Request failed: ${method} ${url}`, error)
                throw error
            } finally {
                this.pendingRequests.delete(cacheKey)
                this.releaseSlot()
            }
        })()

        if (shouldDeduplicate) {
            this.pendingRequests.set(cacheKey, {
                promise: requestPromise,
                timestamp: Date.now(),
                abortController
            })
        }

        return requestPromise
    }

    public async batchFetch(requests: BatchFetchRequest[]): Promise<Response[]> {
        return Promise.all(
            requests.map(({ url, options, optimizerOptions }) =>
                this.fetch(url, options, optimizerOptions)
            )
        )
    }

    public cancelAllRequests(): void {
        this.pendingRequests.forEach((pending) => {
            pending.abortController.abort()
        })

        this.requestQueue.forEach((queued) => {
            queued.reject(new Error('All requests canceled'))
        })

        this.pendingRequests.clear()
        this.activeRequests = 0
        this.requestQueue = []
    }

    public clearCache(pattern?: string): void {
        if (pattern) {
            Array.from(this.requestCache.keys()).forEach((key) => {
                if (key.includes(pattern)) {
                    this.requestCache.delete(key)
                }
            })
            return
        }

        this.requestCache.clear()
    }

    public getStats(): RequestOptimizerStats {
        return {
            activeRequests: this.activeRequests,
            queuedRequests: this.requestQueue.length,
            cachedEntries: this.requestCache.size,
            pendingRequests: this.pendingRequests.size
        }
    }

    public cleanupExpiredCache(): number {
        const initialCount = this.requestCache.size

        Array.from(this.requestCache.keys()).forEach((key) => {
            if (!this.isCacheValid(key)) {
                this.requestCache.delete(key)
            }
        })

        const removedCount = initialCount - this.requestCache.size
        return removedCount
    }

    public cleanupOldPendingRequests(): number {
        const now = Date.now()
        let removedCount = 0

        this.pendingRequests.forEach((pending, key) => {
            if (now - pending.timestamp > PENDING_REQUEST_TIMEOUT_MS) {
                pending.abortController.abort()
                this.pendingRequests.delete(key)
                removedCount++
            }
        })

        return removedCount
    }
}

export const requestOptimizer = new RequestOptimizer()

export const optimizedFetch = requestOptimizer.fetch.bind(requestOptimizer)
