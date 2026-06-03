import { NextRequest } from 'next/server'
import { passwordResetService } from '@/services/auth'
import {
  withErrorHandler,
  parseBody,
  validateRequired,
  successResponse,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const APP_URL_CACHE_TTL_MS = 60_000

const appUrlCache = new Map<string, { value: string; expiresAt: number }>()

function nowMs(): number {
  return Date.now()
}

function resolveAppUrl(request: NextRequest): string {
  const origin = request.nextUrl.origin
  const cached = appUrlCache.get(origin)
  const ts = nowMs()

  if (cached && cached.expiresAt > ts) {
    return cached.value
  }

  const value = process.env.NEXT_PUBLIC_APP_URL || origin
  appUrlCache.set(origin, { value, expiresAt: ts + APP_URL_CACHE_TTL_MS })
  return value
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{ email: string }>(request)
  validateRequired(body, ['email'])

  const appUrl = resolveAppUrl(request)

  const result = await passwordResetService.initiateReset({
    email: body.email,
    appUrl,
  })

  return successResponse({ data: result })
})
