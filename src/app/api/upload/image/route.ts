import { NextRequest } from 'next/server'
import { uploadService } from '@/services/upload'
import {
  withErrorHandler,
  successResponse,
  errorResponse,
} from '@/features/common'
import type { AuthVerificationResult } from '@/services/upload'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const AUTH_CACHE_TTL_MS = 20_000
const authCache = new Map<string, CacheEntry<AuthVerificationResult>>()
const authInFlight = new Map<string, Promise<AuthVerificationResult>>()

function getCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = cache.get(key)
  if (!hit) {
    return null
  }

  if (hit.expiresAt <= Date.now()) {
    cache.delete(key)
    return null
  }

  return hit.value
}

function setCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  })
}

function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) {
    return null
  }

  const parts = authHeader.split(' ')
  if (parts.length < 2 || parts[0].toLowerCase() !== 'bearer') {
    return null
  }

  const token = parts.slice(1).join(' ').trim()
  return token.length > 0 ? token : null
}

async function verifyUserAuthCached(authToken: string): Promise<AuthVerificationResult> {
  const cached = getCacheValue(authCache, authToken)
  if (cached) {
    return cached
  }

  const existingRequest = authInFlight.get(authToken)
  if (existingRequest) {
    return existingRequest
  }

  const request = uploadService.verifyUserAuth(authToken)
  authInFlight.set(authToken, request)

  try {
    const result = await request
    setCacheValue(authCache, authToken, result, AUTH_CACHE_TTL_MS)
    return result
  } finally {
    authInFlight.delete(authToken)
  }
}

function extractFile(formData: FormData): File | null {
  const value = formData.get('file')
  return value instanceof File ? value : null
}

function extractFolder(formData: FormData): string {
  const value = formData.get('folder')
  if (typeof value !== 'string') {
    return 'general'
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : 'general'
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const authToken = extractBearerToken(request.headers.get('authorization'))
  if (!authToken) {
    return errorResponse('Missing authorization header', 401)
  }

  const authResult = await verifyUserAuthCached(authToken)
  if (!authResult.valid || !authResult.userId) {
    return errorResponse(authResult.error || 'Unauthorized', 401)
  }

  const formData = await request.formData()
  const file = extractFile(formData)
  const folder = extractFolder(formData)

  if (!file) {
    return errorResponse('No file provided', 400)
  }

  const result = await uploadService.uploadImage(file, authResult.userId, folder)

  if (!result.success) {
    return errorResponse(result.error || 'Upload failed', 400)
  }

  return successResponse({
    message: 'Image uploaded successfully',
    url: result.url,
    path: result.path,
    file_name: result.file_name,
  })
})
