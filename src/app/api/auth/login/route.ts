import { NextRequest } from 'next/server'
import { AuthService } from '@/services/auth'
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

type LoginBody = { email: string; password: string; captchaToken?: string }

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

async function verifyCaptchaOrThrow(captchaToken: string | undefined, ip: string): Promise<void> {
  const captcha = await verifyTurnstileToken(captchaToken, ip)
  if (!captcha.success) {
    throw new ValidationError('Verifikasi captcha gagal. Silakan coba lagi.')
  }
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<LoginBody>(request)
  validateRequired(body, ['email', 'password'])

  const ip = getClientIp(request)
  await verifyCaptchaOrThrow(body.captchaToken, ip)

  const result = await AuthService.login(body.email, body.password)

  return successResponse({
    data: {
      id: result.user.id,
      email: result.user.email,
      full_name: result.user.full_name,
      avatar_url: result.user.avatar_url,
      subscription_plan: result.user.subscription_plan,
      subscription_status: result.user.subscription_status,
      balance: result.user.balance,
    },
  })
})
