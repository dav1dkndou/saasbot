import { NextRequest, NextResponse } from 'next/server'
import { adminBotService } from '@/services/admin-bot'
import { withSuspendedCheck } from '@/lib/auth-utils'
import { logger } from '@/lib/logger'
import type { AdminBotConfig } from '@/services/admin-bot'
import { createSafeZIPResponse } from '@/lib/compression-utils'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type GenerateAdminBotRequest = {
  bot_id: string
  bot_token: string
  config: AdminBotConfig
}

type CachedZipPayload = {
  zipBuffer: Buffer
  filename: string
}

const ZIP_CACHE_TTL_MS = 45_000

const zipCache = new Map<string, { data: CachedZipPayload; expiresAt: number }>()
const zipInFlight = new Map<string, Promise<CachedZipPayload>>()

function nowMs(): number {
  return Date.now()
}

function sanitizeFilename(name: string): string {
  return `${name.replace(/[^a-zA-Z0-9]/g, '-')}-admin-bot.zip`
}

function normalizeForCache(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeForCache)
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
    return Object.fromEntries(entries.map(([key, nested]) => [key, normalizeForCache(nested)]))
  }
  return value
}

function buildCacheKey(userId: string, payload: GenerateAdminBotRequest): string {
  const normalized = normalizeForCache({
    userId,
    bot_id: payload.bot_id,
    bot_token: payload.bot_token,
    config: payload.config,
  })
  return JSON.stringify(normalized)
}

function isValidPayload(payload: GenerateAdminBotRequest): boolean {
  if (!payload.bot_id || !payload.bot_token || !payload.config) {
    return false
  }
  if (!payload.config.adminTelegramId || !payload.config.botName) {
    return false
  }
  return true
}

function getInvalidPayloadError(payload: GenerateAdminBotRequest): string {
  if (!payload.bot_id || !payload.bot_token || !payload.config) {
    return 'Missing required parameters'
  }
  return 'Admin Telegram ID and bot name are required'
}

async function generateAdminBotZipCached(userId: string, payload: GenerateAdminBotRequest): Promise<CachedZipPayload> {
  const key = buildCacheKey(userId, payload)
  const ts = nowMs()
  const cached = zipCache.get(key)

  if (cached && cached.expiresAt > ts) {
    return cached.data
  }

  const inFlight = zipInFlight.get(key)
  if (inFlight) {
    return inFlight
  }

  const request = adminBotService
    .generateAdminBot({
      botId: payload.bot_id,
      botToken: payload.bot_token,
      config: payload.config,
      userId,
    })
    .then((zipBuffer) => {
      const data = {
        zipBuffer,
        filename: sanitizeFilename(payload.config.botName),
      }
      zipCache.set(key, { data, expiresAt: nowMs() + ZIP_CACHE_TTL_MS })
      return data
    })
    .finally(() => {
      zipInFlight.delete(key)
    })

  zipInFlight.set(key, request)
  return request
}

export const POST = withSuspendedCheck(async (request: NextRequest, { user: { user } }) => {
  try {
    const payload = (await request.json()) as GenerateAdminBotRequest

    if (!isValidPayload(payload)) {
      return NextResponse.json({ success: false, error: getInvalidPayloadError(payload) }, { status: 400 })
    }

    const { zipBuffer, filename } = await generateAdminBotZipCached(user.id, payload)

    return createSafeZIPResponse(zipBuffer, filename) as unknown as NextResponse
  } catch (error) {
    logger.error('[Admin Bot] Generate admin bot error:', error)
    const errorMessage = error instanceof Error ? error.message : 'Internal server error'
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 })
  }
})
