'use client'

import { apiInstance } from '@/lib/axios'
import type { Method } from 'axios'

const DEFAULT_METHOD: Method = 'GET'

function toAxiosMethod(method?: string): Method {
  if (!method) {
    return DEFAULT_METHOD
  }

  return method.toUpperCase() as Method
}

function toRecordHeaders(headers?: HeadersInit): Record<string, string> | undefined {
  if (!headers) {
    return undefined
  }

  if (headers instanceof Headers) {
    return Object.fromEntries(headers.entries())
  }

  if (Array.isArray(headers)) {
    return Object.fromEntries(headers)
  }

  return headers
}

export async function safeFetchWithErrorHandling(url: string, options?: RequestInit) {
  console.warn('[DEPRECATED] safeFetchWithErrorHandling is deprecated. Use apiInstance from @/lib/axios directly.')

  const { data } = await apiInstance.request({
    url,
    method: toAxiosMethod(options?.method),
    headers: toRecordHeaders(options?.headers),
    data: options?.body,
  })

  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  })
}
