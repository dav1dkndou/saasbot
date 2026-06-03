import { NextRequest, NextResponse } from 'next/server'
import { createRouteHandlerSupabase } from '@/lib/supabase'
import { withdrawalsService } from '@/services/withdrawals'
import {
  withErrorHandler,
  successResponse,
  errorResponse,
  parseQueryParams,
  parseBody,
  validateRequired,
  AuthenticationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type WithdrawalAction = 'available-revenue' | 'history' | 'stats'

type WithdrawalRequestBody = {
  amount: number
  bankAccountId: string
}

const resolveAuthenticatedUserId = async (): Promise<string> => {
  const supabase = await createRouteHandlerSupabase()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new AuthenticationError('Unauthorized')
  }

  return user.id
}

const createRequestCache = () => {
  const cache = new Map<string, unknown>()

  return async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
    if (cache.has(key)) {
      return cache.get(key) as T
    }

    const result = await loader()
    cache.set(key, result)
    return result
  }
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const userId = await resolveAuthenticatedUserId()
  const getCached = createRequestCache()

  const params = parseQueryParams(request.url)
  const action = typeof params.action === 'string' ? (params.action as WithdrawalAction) : undefined

  if (action === 'available-revenue') {
    const availableRevenue = await getCached('available-revenue', () =>
      withdrawalsService.calculateAvailableRevenue(userId)
    )
    return NextResponse.json({ success: true, data: { availableRevenue } })
  }

  if (action === 'history') {
    const withdrawals = await getCached('history', () =>
      withdrawalsService.getWithdrawalHistory(userId)
    )
    const mappedWithdrawals = withdrawals.map((w) => ({
      ...w,
      requested_at: w.created_at,
    }))
    return NextResponse.json({ success: true, data: { withdrawals: mappedWithdrawals } })
  }

  if (action === 'stats') {
    const stats = await getCached('stats', () => withdrawalsService.getWithdrawalStats(userId))
    return NextResponse.json({ success: true, data: stats })
  }

  return errorResponse('Invalid action', 400)
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  const userId = await resolveAuthenticatedUserId()

  const body = await parseBody<WithdrawalRequestBody>(request)
  validateRequired(body, ['amount', 'bankAccountId'])

  const result = await withdrawalsService.createWithdrawal(
    userId,
    {
      amount: body.amount,
      bankAccountId: body.bankAccountId,
    },
    request
  )

  return successResponse(result)
})
