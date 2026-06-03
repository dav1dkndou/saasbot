import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '../../_utils'

type SubscriptionPlanRow = Record<string, unknown>

type PlansCache = {
  data: SubscriptionPlanRow[]
  expiresAt: number
}

const PLANS_CACHE_TTL_MS = 30 * 1000
let plansCache: PlansCache | null = null

export async function GET(request: NextRequest) {
  try {
    const now = Date.now()
    if (plansCache && plansCache.expiresAt > now) {
      return NextResponse.json(plansCache.data, {
        headers: {
          'Content-Type': 'application/json',
        },
      })
    }

    const { supabaseSrv } = await assertSuperAdmin(request)

    const { data: plans, error } = await supabaseSrv
      .from('subscription_plans')
      .select('*')
      .order('price', { ascending: true })

    if (error) throw error

    const safePlans = (plans || []) as SubscriptionPlanRow[]
    plansCache = {
      data: safePlans,
      expiresAt: now + PLANS_CACHE_TTL_MS
    }

    return NextResponse.json(safePlans, {
      headers: {
        'Content-Type': 'application/json',
      },
    })
  } catch (e) {
    if (e instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ success: false, error: String((e instanceof Error ? e.message : String(e)) || e) }, { status: 500 })
  }
}
