import { NextRequest, NextResponse } from 'next/server'
import { adminWithdrawalsService } from '@/services/admin-withdrawals'
import { assertSuperAdmin } from '@/app/api/super-admin/_utils'
import type { UpdateWithdrawalStatusParams } from '@/services/admin-withdrawals'
import {
  withErrorHandler,
  errorResponse,
  parseBody,
  validateRequired,
  ValidationError,
  AuthenticationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type GetWithdrawalsResult = Awaited<ReturnType<typeof adminWithdrawalsService.getWithdrawals>>
type GetWithdrawalStatsResult = Awaited<ReturnType<typeof adminWithdrawalsService.getWithdrawalStats>>

const CACHE_TTL = {
  withdrawalsMs: 15_000,
  statsMs: 20_000,
}

const withdrawalsCache = new Map<string, { data: GetWithdrawalsResult; expiresAt: number }>()
const withdrawalsInFlight = new Map<string, Promise<GetWithdrawalsResult>>()

const statsCache = new Map<string, { data: GetWithdrawalStatsResult; expiresAt: number }>()
const statsInFlight = new Map<string, Promise<GetWithdrawalStatsResult>>()

function nowMs() {
  return Date.now()
}

function invalidateWithdrawalCaches() {
  withdrawalsCache.clear()
  withdrawalsInFlight.clear()
  statsCache.clear()
  statsInFlight.clear()
}

function toPositiveInt(value: string | null, fallback: number): number {
  if (!value) return fallback
  const parsed = Number.parseInt(value, 10)
  if (Number.isNaN(parsed) || parsed < 1) return fallback
  return parsed
}

function buildWithdrawalsKey(status: string | undefined, page: number, limit: number): string {
  return `${status || 'all'}:${page}:${limit}`
}

function buildStatsKey(userId?: string): string {
  return userId || 'all'
}

async function getWithdrawalsCached(status: string | undefined, page: number, limit: number): Promise<GetWithdrawalsResult> {
  const key = buildWithdrawalsKey(status, page, limit)
  const ts = nowMs()
  const cached = withdrawalsCache.get(key)

  if (cached && cached.expiresAt > ts) {
    return cached.data
  }

  const inFlight = withdrawalsInFlight.get(key)
  if (inFlight) {
    return inFlight
  }

  const request = adminWithdrawalsService
    .getWithdrawals(status, page, limit)
    .then((result) => {
      withdrawalsCache.set(key, { data: result, expiresAt: nowMs() + CACHE_TTL.withdrawalsMs })
      return result
    })
    .finally(() => {
      withdrawalsInFlight.delete(key)
    })

  withdrawalsInFlight.set(key, request)
  return request
}

async function getWithdrawalStatsCached(userId?: string): Promise<GetWithdrawalStatsResult> {
  const key = buildStatsKey(userId)
  const ts = nowMs()
  const cached = statsCache.get(key)

  if (cached && cached.expiresAt > ts) {
    return cached.data
  }

  const inFlight = statsInFlight.get(key)
  if (inFlight) {
    return inFlight
  }

  const request = adminWithdrawalsService
    .getWithdrawalStats(userId)
    .then((result) => {
      statsCache.set(key, { data: result, expiresAt: nowMs() + CACHE_TTL.statsMs })
      return result
    })
    .finally(() => {
      statsInFlight.delete(key)
    })

  statsInFlight.set(key, request)
  return request
}

async function requireSuperAdmin(request: NextRequest) {
  try {
    return await assertSuperAdmin(request)
  } catch {
    throw new AuthenticationError('Unauthorized')
  }
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  await requireSuperAdmin(request)

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') || undefined
  const page = toPositiveInt(searchParams.get('page'), 1)
  const limit = toPositiveInt(searchParams.get('limit'), 10)

  const result = await getWithdrawalsCached(status, page, limit)

  return NextResponse.json(result)
})

export const PATCH = withErrorHandler(async (request: NextRequest) => {
  await requireSuperAdmin(request)

  const body = await parseBody<UpdateWithdrawalStatusParams>(request)
  validateRequired(body, ['withdrawalId', 'status', 'processedBy'])

  const result = await adminWithdrawalsService.updateWithdrawalStatus(body)

  if (!result.success) {
    return errorResponse(result.error || 'Failed to update withdrawal', 400)
  }

  invalidateWithdrawalCaches()

  return NextResponse.json(result)
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  await requireSuperAdmin(request)

  const body = await parseBody<{ action: string; userId?: string }>(request)
  const { action, userId } = body

  if (action !== 'stats') {
    throw new ValidationError('Invalid action')
  }

  const result = await getWithdrawalStatsCached(userId)

  return NextResponse.json(result)
})
