import { NextRequest, NextResponse } from 'next/server'
import {
  checkTransactionLimitAction,
  getTransactionLimitsOverview
} from '@/lib/transaction-limits-service'

const PROCESS_TRANSACTION_ACTION = 'process_transaction'
const LIMIT_CHECK_REQUIRED_MESSAGE = 'User ID required for transaction limit check'
const LIMIT_EXCEEDED_MESSAGE = 'Transaction limit exceeded'
const LIMIT_CHECK_FAILED_MESSAGE = 'Unable to verify transaction limits'

type MiddlewareHandler = (request: NextRequest, ...args: unknown[]) => Promise<NextResponse>

interface TransactionLimitsOverview {
  limits: {
    max_transactions_per_month: number
  }
  usage: {
    transactions_this_month: number
  }
  usage_percentage: number
}

interface TransactionLimitCheckResult {
  allowed: boolean
  current_usage: number
  limit: number
  remaining: string | number
  message: string
  upgrade_required: boolean
}

export async function checkTransactionLimits(
  authUserId: string
): Promise<TransactionLimitCheckResult> {
  try {
    return await checkTransactionLimitAction(authUserId, PROCESS_TRANSACTION_ACTION)
  } catch (error) {
    console.error('Error checking transaction limits:', error)

    return {
      allowed: true,
      current_usage: 0,
      limit: 1000,
      remaining: 'unknown',
      message: LIMIT_CHECK_FAILED_MESSAGE,
      upgrade_required: false
    }
  }
}

export function withTransactionLimits(handler: MiddlewareHandler) {
  return async (request: NextRequest, ...args: unknown[]) => {
    try {
      const body = (await request.json()) as Record<string, unknown>
      const authUserId = body.user_id || body.auth_user_id

      if (!authUserId) {
        return NextResponse.json(
          { error: LIMIT_CHECK_REQUIRED_MESSAGE },
          { status: 400 }
        )
      }

      const limitCheck = await checkTransactionLimits(String(authUserId))

      if (!limitCheck.allowed) {
        return NextResponse.json(
          {
            error: LIMIT_EXCEEDED_MESSAGE,
            details: {
              current_usage: limitCheck.current_usage,
              limit: limitCheck.limit,
              message: limitCheck.message,
              upgrade_required: limitCheck.upgrade_required
            }
          },
          { status: 429 }
        )
      }

      const newRequest = new NextRequest(request.url, {
        method: request.method,
        headers: request.headers,
        body: JSON.stringify(body)
      })

      return handler(newRequest, ...args)
    } catch (error) {
      console.error('Transaction limits middleware error:', error)
      return handler(request, ...args)
    }
  }
}

export async function getTransactionLimits(
  authUserId: string
): Promise<TransactionLimitsOverview | null> {
  try {
    return await getTransactionLimitsOverview(authUserId) as TransactionLimitsOverview
  } catch (error) {
    console.error('Error getting transaction limits:', error)
    return null
  }
}

export async function isApproachingTransactionLimit(authUserId: string): Promise<boolean> {
  try {
    const limits = await getTransactionLimits(authUserId)

    if (!limits || limits.limits.max_transactions_per_month === -1) {
      return false
    }

    return limits.usage_percentage >= 80
  } catch (error) {
    console.error('Error checking if approaching transaction limit:', error)
    return false
  }
}

export async function getRemainingTransactions(authUserId: string): Promise<number | 'unlimited'> {
  try {
    const limits = await getTransactionLimits(authUserId)

    if (!limits) {
      return 0
    }

    if (limits.limits.max_transactions_per_month === -1) {
      return 'unlimited'
    }

    return Math.max(0, limits.limits.max_transactions_per_month - limits.usage.transactions_this_month)
  } catch (error) {
    console.error('Error getting remaining transactions:', error)
    return 0
  }
}
