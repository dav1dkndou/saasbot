import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '../../_utils'
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import { validateAndNormalizePlanPayload } from '@/features/super-admin/modules/subscriptions/lib/validation'

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv, user } = await assertSuperAdmin(request)
    const body = await request.json()

    const normalized = validateAndNormalizePlanPayload(body, { isUpdate: false })
    if (!normalized.ok) {
      return NextResponse.json({ success: false, error: normalized.error }, { status: 400 })
    }

    const slug = normalized.data.slug as string

    const { data: existingPlan, error: existingPlanError } = await supabaseSrv
      .from('subscription_plans')
      .select('id')
      .eq('slug', slug)
      .maybeSingle()

    if (existingPlanError) {
      throw existingPlanError
    }

    if (existingPlan) {
      return NextResponse.json({ success: false, error: `Plan slug already exists: ${slug}` }, { status: 409 })
    }

    const { data: newPlan, error } = await supabaseSrv
      .from('subscription_plans')
      .insert({
        ...normalized.data,
        trial_days: 0
      })
      .select()
      .single()

    if (error) throw error

    const activityLogger = new ActivityLogger(request)
    await activityLogger.log({
      user_id: user.id,
      action: ActivityTypes.ADMIN_ACTION,
      resource_type: ResourceTypes.SUBSCRIPTION,
      resource_id: newPlan.id,
      description: 'Super admin created subscription plan',
      metadata: { action: 'create_plan', payload: normalized.data }
    })

    return NextResponse.json(newPlan, {
      headers: {
        'Content-Type': 'application/json',
      },
    })
  } catch (e: unknown) {
    logger.error('[CreatePlan] API error:', e)
    if (e instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    const message = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
