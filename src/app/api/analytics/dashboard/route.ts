import { NextRequest, NextResponse } from 'next/server'
import { analyticsService } from '@/services/analytics'
import {
  withErrorHandler,
  parseQueryParams,
  parseBody,
  validateRequired,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type DashboardAnalyticsData = Awaited<ReturnType<typeof analyticsService.getDashboardAnalytics>>

const DASHBOARD_CACHE_TTL_MS = 15_000

const dashboardCache = new Map<string, { data: DashboardAnalyticsData; expiresAt: number }>()
const dashboardInFlight = new Map<string, Promise<DashboardAnalyticsData>>()

function nowMs(): number {
  return Date.now()
}

async function getDashboardAnalyticsCached(botToken: string): Promise<DashboardAnalyticsData> {
  const cached = dashboardCache.get(botToken)
  const ts = nowMs()

  if (cached && cached.expiresAt > ts) {
    return cached.data
  }

  const inFlight = dashboardInFlight.get(botToken)
  if (inFlight) {
    return inFlight
  }

  const request = analyticsService
    .getDashboardAnalytics(botToken)
    .then((data) => {
      dashboardCache.set(botToken, { data, expiresAt: nowMs() + DASHBOARD_CACHE_TTL_MS })
      return data
    })
    .finally(() => {
      dashboardInFlight.delete(botToken)
    })

  dashboardInFlight.set(botToken, request)
  return request
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url)
  validateRequired(params, ['bot_token'])

  const data = await getDashboardAnalyticsCached(params.bot_token)

  return NextResponse.json({
    success: true,
    data
  })
})

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{ bot_token: string }>(request)
  validateRequired(body, ['bot_token'])

  const data = await getDashboardAnalyticsCached(body.bot_token)

  return NextResponse.json({
    success: true,
    data
  })
})
