import { NextRequest } from 'next/server'
import { createServerSupabase, createServiceRoleSupabase } from '@/lib/supabase'
import {
  withErrorHandler,
  successResponse,
  errorResponse,
  AuthenticationError,
  NotFoundError,
  ValidationError,
} from '@/features/common'
import type { TransactionReviewResponse } from '@/types/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type ReviewableTransactionRow = {
  id: string
  is_reviewed: boolean | null
  total_amount: number | null
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const REVIEW_CACHE_TTL_MS = 20_000
const reviewCache = new Map<string, CacheEntry<ReviewableTransactionRow | null>>()
const reviewInFlight = new Map<string, Promise<ReviewableTransactionRow | null>>()

function getCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string): { hit: boolean; value: T | null } {
  const hit = cache.get(key)
  if (!hit) {
    return { hit: false, value: null }
  }

  if (hit.expiresAt <= Date.now()) {
    cache.delete(key)
    return { hit: false, value: null }
  }

  return { hit: true, value: hit.value }
}

function setCacheValue<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  })
}

async function getReviewableTransaction(
  transactionId: string,
  userId: string,
  supabaseAdmin: ReturnType<typeof createServiceRoleSupabase>
): Promise<ReviewableTransactionRow | null> {
  const cacheKey = `${userId}:${transactionId}`
  const cached = getCacheValue(reviewCache, cacheKey)
  if (cached.hit) {
    return cached.value
  }

  const existingRequest = reviewInFlight.get(cacheKey)
  if (existingRequest) {
    return existingRequest
  }

  const request = (async () => {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select(
        `
        id,
        is_reviewed,
        total_amount,
        stores!inner (user_id, name)
      `
      )
      .eq('id', transactionId)
      .eq('stores.user_id', userId)
      .single()

    if (error || !data) {
      setCacheValue(reviewCache, cacheKey, null, REVIEW_CACHE_TTL_MS)
      return null
    }

    const transaction: ReviewableTransactionRow = {
      id: data.id,
      is_reviewed: data.is_reviewed,
      total_amount: data.total_amount,
    }

    setCacheValue(reviewCache, cacheKey, transaction, REVIEW_CACHE_TTL_MS)
    return transaction
  })()

  reviewInFlight.set(cacheKey, request)

  try {
    return await request
  } finally {
    reviewInFlight.delete(cacheKey)
  }
}

export const POST = withErrorHandler(
  async (_request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const supabase = await createServerSupabase()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      throw new AuthenticationError('Unauthorized - Please login')
    }

    const { id: transactionId } = await params

    if (!transactionId || typeof transactionId !== 'string') {
      throw new ValidationError('Invalid transaction ID')
    }

    const supabaseAdmin = createServiceRoleSupabase()

    const transaction = await getReviewableTransaction(transactionId, user.id, supabaseAdmin)

    if (!transaction) {
      throw new NotFoundError('Transaction or access denied')
    }

    if (transaction.is_reviewed) {
      return errorResponse('Transaction is already marked as reviewed', 400)
    }

    const reviewedAt = new Date().toISOString()

    const { error: updateError } = await supabaseAdmin
      .from('orders')
      .update({
        is_reviewed: true,
        reviewed_at: reviewedAt,
        reviewed_by: user.id,
        updated_at: reviewedAt,
      })
      .eq('id', transactionId)

    if (updateError) {
      throw new Error('Failed to mark transaction as reviewed')
    }

    reviewCache.delete(`${user.id}:${transactionId}`)

    try {
      await supabaseAdmin.from('activity_logs').insert({
        user_id: user.id,
        action: 'transaction_reviewed',
        entity_type: 'order',
        entity_id: transactionId,
        metadata: {
          transaction_id: transactionId,
          amount: transaction.total_amount,
          reviewed_at: reviewedAt,
        },
      })
    } catch {}

    const response: TransactionReviewResponse = {
      success: true,
      message: 'Transaction marked as reviewed',
    }
    return successResponse(response)
  }
)
