import { logger } from '@/lib/logger'

type CloudflareTurnstileResponse = {
  success?: boolean
  'error-codes'?: string[]
  challenge_ts?: string
  hostname?: string
  action?: string
  cdata?: string
}

interface TurnstileVerifyResult {
  success: boolean
  reason?: string
  data?: CloudflareTurnstileResponse
}

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

function getTurnstileSecret(): string {
  return process.env.TURNSTILE_SECRET_KEY || ''
}

function getTokenPreview(token?: string | null): string {
  return token ? `${token.substring(0, 20)}...` : 'NULL'
}

function buildVerifyParams(secret: string, token: string, remoteIp?: string): string {
  const params = new URLSearchParams()
  params.append('secret', secret)
  params.append('response', token)
  if (remoteIp) {
    params.append('remoteip', remoteIp)
  }
  return params.toString()
}

async function parseTurnstileResponse(resp: Response): Promise<CloudflareTurnstileResponse | null> {
  try {
    return (await resp.json()) as CloudflareTurnstileResponse
  } catch (error) {
    logger.error('[Turnstile] Failed to parse JSON response:', error)
    return null
  }
}

export async function verifyTurnstileToken(
  token?: string | null,
  remoteIp?: string
): Promise<TurnstileVerifyResult> {
  const secret = getTurnstileSecret()

  logger.dev('[Turnstile] Verifying token:', {
    hasSecret: !!secret,
    hasToken: !!token,
    tokenPreview: getTokenPreview(token),
    remoteIp
  })

  if (!secret) {
    logger.dev('[Turnstile] Bypass: no secret configured')
    return { success: true, reason: 'bypass-no-secret' }
  }

  if (!token) {
    logger.warn('[Turnstile] Missing token')
    return { success: false, reason: 'missing_token' }
  }

  const body = buildVerifyParams(secret, token, remoteIp)

  try {
    const resp = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    })

    if (!resp.ok) {
      logger.error('[Turnstile] HTTP error:', resp.status, resp.statusText)
      return { success: false, reason: 'http_error' }
    }

    const data = await parseTurnstileResponse(resp)
    if (!data) {
      return { success: false, reason: 'invalid_json' }
    }

    logger.dev('[Turnstile] Cloudflare response:', JSON.stringify(data))
    return { success: !!data.success, data }
  } catch (err) {
    logger.error('[Turnstile] Network error:', err)
    return { success: false, reason: 'network_error' }
  }
}
