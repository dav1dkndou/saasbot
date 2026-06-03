import { logger } from '@/lib/logger'
import { NextRequest } from 'next/server'
import { withErrorHandler, successResponse, AuthenticationError, ValidationError } from '@/features/common'
import { createServerSupabase } from '@/lib/supabase'
import { transactionsService } from '@/services/transactions'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const refundInFlight = new Map<string, Promise<Awaited<ReturnType<typeof transactionsService.refundTransaction>>>>()

async function runRefundOnce(
  transactionId: string,
  userId: string
): Promise<Awaited<ReturnType<typeof transactionsService.refundTransaction>>> {
  const cacheKey = `${userId}:${transactionId}`
  const existingRequest = refundInFlight.get(cacheKey)
  if (existingRequest) {
    return existingRequest
  }

  const request = transactionsService.refundTransaction({
    transactionId,
    userId,
  })

  refundInFlight.set(cacheKey, request)

  try {
    return await request
  } finally {
    refundInFlight.delete(cacheKey)
  }
}

export const POST = withErrorHandler(async (_request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const supabase = await createServerSupabase()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    throw new AuthenticationError('Unauthorized')
  }

  const { id: transactionId } = await params

  if (!transactionId || typeof transactionId !== 'string') {
    throw new ValidationError('Invalid transaction ID')
  }

  logger.dev('[Refund Transaction] Starting refund:', {
    transactionId,
    userId: user.id,
  })

  const result = await runRefundOnce(transactionId, user.id)

  return successResponse(result)
})
