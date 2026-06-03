import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '../../_utils'
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import { validateAndNormalizePlanPayload, validatePlanId } from '@/features/super-admin/modules/subscriptions/lib/validation'
import type { PlanPayloadInput } from '@/features/super-admin/modules/subscriptions/lib/validation'

type UpdatePlanBody = PlanPayloadInput & {
  plan_id?: string
  annual_price?: number
  annual_discount_percentage?: number
  has_annual_option?: boolean
  plan_tier?: string
  trial_days?: number
  [key: string]: unknown
}

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv, user } = await assertSuperAdmin(request)
    const body = (await request.json()) as UpdatePlanBody
    const { plan_id, annual_price, annual_discount_percentage, has_annual_option, plan_tier, trial_days } = body

    const planIdValidation = validatePlanId(plan_id)
    if (!planIdValidation.ok) {
      return NextResponse.json({ success: false, error: planIdValidation.error }, { status: 400 })
    }

    const normalized = validateAndNormalizePlanPayload(body, { isUpdate: true })
    if (!normalized.ok) {
      return NextResponse.json({ success: false, error: normalized.error }, { status: 400 })
    }

    const updateData: Record<string, unknown> = {
      ...normalized.data
    }

    if (annual_price !== undefined) updateData.annual_price = annual_price
    if (annual_discount_percentage !== undefined) updateData.annual_discount_percentage = annual_discount_percentage
    if (has_annual_option !== undefined) updateData.has_annual_option = has_annual_option
    if (plan_tier !== undefined) updateData.plan_tier = plan_tier
    if (trial_days !== undefined) updateData.trial_days = trial_days

    if (updateData.slug !== undefined) {
      const { data: duplicatePlan, error: duplicateError } = await supabaseSrv
        .from('subscription_plans')
        .select('id')
        .eq('slug', String(updateData.slug))
        .neq('id', plan_id)
        .maybeSingle()

      if (duplicateError) {
        throw duplicateError
      }

      if (duplicatePlan) {
        return NextResponse.json({ success: false, error: `Plan slug already exists: ${String(updateData.slug)}` }, { status: 409 })
      }
    }

    const { data: updatedPlan, error } = await supabaseSrv
      .from('subscription_plans')
      .update(updateData)
      .eq('id', plan_id)
      .select()
      .single()

    if (error) {
      logger.error('[UpdatePlan] Database error:', error)
      logger.error('[UpdatePlan] Update data was:', updateData)
      throw error
    }

    const activityLogger = new ActivityLogger(request)
    await activityLogger.log({
      user_id: user.id,
      action: ActivityTypes.ADMIN_ACTION,
      resource_type: ResourceTypes.SUBSCRIPTION,
      resource_id: String(plan_id),
      description: 'Super admin updated subscription plan',
      metadata: { action: 'update_plan', payload: updateData }
    })

    return NextResponse.json(updatedPlan, {
      headers: {
        'Content-Type': 'application/json',
      },
    })
  } catch (e: unknown) {
    logger.error('[UpdatePlan] API error:', e)
    if (e instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    const message = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

