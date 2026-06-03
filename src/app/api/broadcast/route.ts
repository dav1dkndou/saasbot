import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server'
import { broadcastService } from '@/services/broadcast'
import type { BroadcastInput } from '@/services/broadcast'
import {
  withErrorHandler,
  successResponse,
  parseBody,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type BroadcastApiInfo = {
  message: string
  usage: string
  authentication: string
}

const API_INFO_TTL_MS = 60_000

let apiInfoCache: { value: BroadcastApiInfo; expiresAt: number } | null = null
let apiInfoInFlight: Promise<BroadcastApiInfo> | null = null

function nowMs(): number {
  return Date.now()
}

function buildApiInfo(): BroadcastApiInfo {
  return {
    message: 'Broadcast API endpoint',
    usage: 'POST with message, optional image_url, and send_separately flag',
    authentication: 'Requires Authorization header with Bearer token',
  }
}

async function getApiInfoCached(): Promise<BroadcastApiInfo> {
  const cached = apiInfoCache
  const ts = nowMs()
  if (cached && cached.expiresAt > ts) {
    return cached.value
  }

  if (apiInfoInFlight) {
    return apiInfoInFlight
  }

  apiInfoInFlight = Promise.resolve(buildApiInfo())
    .then((value) => {
      apiInfoCache = { value, expiresAt: nowMs() + API_INFO_TTL_MS }
      return value
    })
    .finally(() => {
      apiInfoInFlight = null
    })

  return apiInfoInFlight
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<BroadcastInput>(request)

  logger.dev('[Broadcast Route] Received request:', {
    hasMessage: !!body.message,
    messageLength: body.message?.length || 0,
    hasBotToken: !!body.bot_token,
    botTokenPreview: body.bot_token ? `${body.bot_token.substring(0, 10)}...` : 'none',
    hasBotId: !!body.bot_id,
    broadcastId: body.broadcast_id
  })

  const result = await broadcastService.sendBroadcast(
    {
      message: body.message,
      image_url: body.image_url,
      send_separately: body.send_separately,
      bot_token: body.bot_token,
      bot_id: body.bot_id,
      broadcast_id: body.broadcast_id,
      client_timestamp: body.client_timestamp,
      admin_chat_id: body.admin_chat_id,
      progress_message_id: body.progress_message_id,
    },
    request
  )

  return successResponse(result)
})

export const GET = withErrorHandler(async () => {
  const payload = await getApiInfoCached()
  return successResponse(payload)
})
