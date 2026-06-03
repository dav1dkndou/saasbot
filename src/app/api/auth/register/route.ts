import { NextRequest } from 'next/server'
import { registerService } from '@/services/auth'
import {
  withErrorHandler,
  parseBody,
  validateRequired,
  successResponse,
  ValidationError,
} from '@/features/common'
import { verifyTurnstileToken } from '@/lib/turnstile'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RegisterBody = { email: string; password: string; fullName: string; captchaToken?: string }

const APP_URL_CACHE_TTL_MS = 60_000
const appUrlCache = new Map<string, { value: string; expiresAt: number }>()

function nowMs(): number {
  return Date.now()
}

function getClientIp(request: NextRequest): string {
  const directIp = request.headers.get('cf-connecting-ip')
  if (directIp) {
    return directIp
  }

  const forwarded = request.headers.get('x-forwarded-for')
  if (!forwarded) {
    return ''
  }

  return forwarded.split(',')[0]?.trim() || ''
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

async function verifyCaptchaOrThrow(captchaToken: string | undefined, ip: string): Promise<void> {
  const captcha = await verifyTurnstileToken(captchaToken, ip)
  if (!captcha.success) {
    throw new ValidationError('Verifikasi captcha gagal. Silakan coba lagi.')
  }
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<RegisterBody>(request)
  validateRequired(body, ['email', 'password', 'fullName'])

  const ip = getClientIp(request)
  await verifyCaptchaOrThrow(body.captchaToken, ip)

  const appUrl = resolveAppUrl(request)

  const result = await registerService.register({
    email: body.email,
    password: body.password,
    fullName: body.fullName,
    appUrl,
  })

  return successResponse({ data: result })
})
