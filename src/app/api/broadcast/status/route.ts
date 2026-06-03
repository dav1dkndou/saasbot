import { NextRequest } from 'next/server'
import { BroadcastService } from '@/services/broadcast'
import {
  withErrorHandler,
  successResponse,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type BroadcastStatusPayload = {
  status: string
  message?: string
  broadcast_id?: string
  progress?: unknown
  created_at?: unknown
  completed_at?: unknown
}

const STATUS_CACHE_TTL_MS = 3_000

const statusCache = new Map<string, { value: BroadcastStatusPayload; expiresAt: number }>()
const statusInFlight = new Map<string, Promise<BroadcastStatusPayload>>()

function nowMs(): number {
  return Date.now()
}

async function getBroadcastStatusCached(broadcastId: string): Promise<BroadcastStatusPayload> {
  const ts = nowMs()
  const cached = statusCache.get(broadcastId)
  if (cached && cached.expiresAt > ts) {
    return cached.value
  }

  const inFlight = statusInFlight.get(broadcastId)
  if (inFlight) {
    return inFlight
  }

  const request = Promise.resolve().then(() => {
    const job = BroadcastService.getJobStatus(broadcastId)
    if (!job) {
      return {
        broadcast_id: broadcastId,
        status: 'not_found',
        message: 'Broadcast tidak ditemukan atau sudah expired',
      }
    }

    return {
      broadcast_id: broadcastId,
      status: job.status,
      progress: job.progress,
      created_at: job.created_at,
      completed_at: job.completed_at,
    }
  })
    .then((value) => {
      statusCache.set(broadcastId, { value, expiresAt: nowMs() + STATUS_CACHE_TTL_MS })
      return value
    })
    .finally(() => {
      statusInFlight.delete(broadcastId)
    })

  statusInFlight.set(broadcastId, request)
  return request
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const broadcastId = request.nextUrl.searchParams.get('id')

  if (!broadcastId) {
    return successResponse({
      status: 'error',
      message: 'broadcast_id is required (use ?id=xxx)',
    })
  }

  const payload = await getBroadcastStatusCached(broadcastId)
  return successResponse(payload)
})
