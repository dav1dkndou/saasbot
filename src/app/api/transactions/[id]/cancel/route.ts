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

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type OwnedTransactionRow = {
  id: string
  status: string | null
  payment_status: string | null
  notes: string | null
  total_amount: number | null
  telegram_user_id: string | null
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const TRANSACTION_CACHE_TTL_MS = 20_000
const transactionCache = new Map<string, CacheEntry<OwnedTransactionRow | null>>()
const transactionInFlight = new Map<string, Promise<OwnedTransactionRow | null>>()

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

async function getOwnedTransaction(
  transactionId: string,
  userId: string,
  supabaseAdmin: ReturnType<typeof createServiceRoleSupabase>
): Promise<OwnedTransactionRow | null> {
  const cacheKey = `${userId}:${transactionId}`
  const cached = getCacheValue(transactionCache, cacheKey)
  if (cached.hit) {
    return cached.value
  }

  const existingRequest = transactionInFlight.get(cacheKey)
  if (existingRequest) {
    return existingRequest
  }

  const request = (async () => {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select(
        `
        id,
        status,
        payment_status,
        notes,
        total_amount,
        telegram_user_id,
        stores!inner (user_id, name),
        customers (id, telegram_id, first_name, balance, bot_id)
      `
      )
      .eq('id', transactionId)
      .eq('stores.user_id', userId)
      .single()

    if (error || !data) {
      setCacheValue(transactionCache, cacheKey, null, TRANSACTION_CACHE_TTL_MS)
      return null
    }

    const transaction: OwnedTransactionRow = {
      id: data.id,
      status: data.status,
      payment_status: data.payment_status,
      notes: data.notes,
      total_amount: data.total_amount,
      telegram_user_id: data.telegram_user_id,
    }

    setCacheValue(transactionCache, cacheKey, transaction, TRANSACTION_CACHE_TTL_MS)
    return transaction
  })()

  transactionInFlight.set(cacheKey, request)

  try {
    return await request
  } finally {
    transactionInFlight.delete(cacheKey)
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

    const transaction = await getOwnedTransaction(transactionId, user.id, supabaseAdmin)

    if (!transaction) {
      throw new NotFoundError('Transaction or access denied')
    }

    if (transaction.status !== 'pending' && transaction.payment_status !== 'pending') {
      return errorResponse('Only pending transactions can be cancelled', 400)
    }

    if (transaction.status === 'cancelled') {
      return errorResponse('Transaction is already cancelled', 400)
    }

    const timestamp = new Date().toISOString()

    const { error: updateError } = await supabaseAdmin
      .from('orders')
      .update({
        status: 'cancelled',
        payment_status: 'failed',
        updated_at: timestamp,
        notes: transaction.notes
          ? `${transaction.notes}\n[${timestamp}] Transaction cancelled by admin`
          : `[${timestamp}] Transaction cancelled by admin`,
      })
      .eq('id', transactionId)

    if (updateError) {
      throw new Error('Failed to cancel transaction')
    }

    transactionCache.delete(`${user.id}:${transactionId}`)

    try {
      await supabaseAdmin.from('activity_logs').insert({
        user_id: user.id,
        action: 'transaction_cancelled',
        entity_type: 'order',
        entity_id: transactionId,
        metadata: {
          transaction_id: transactionId,
          amount: transaction.total_amount,
          customer_telegram_id: transaction.telegram_user_id,
          previous_status: transaction.status,
          cancelled_at: timestamp,
        },
      })
    } catch {}

    return successResponse({
      message: 'Transaction cancelled successfully',
      transaction: {
        id: transactionId,
        status: 'cancelled',
        payment_status: 'failed',
      },
    })
  }
)
