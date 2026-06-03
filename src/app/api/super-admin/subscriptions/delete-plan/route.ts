import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '../../_utils'
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import { validatePlanId } from '@/features/super-admin/modules/subscriptions/lib/validation'

type DeletePlanBody = {
  plan_id?: string
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabaseSrv: supabase, user } = await assertSuperAdmin(request)

    const body = (await request.json()) as DeletePlanBody
    const { plan_id } = body

    const planIdValidation = validatePlanId(plan_id)
    if (!planIdValidation.ok) {
      return NextResponse.json({ success: false, error: planIdValidation.error }, { status: 400 })
    }

    const { data: planData, error: planError } = await supabase
      .from('subscription_plans')
      .select('id, name, slug')
      .eq('id', plan_id)
      .single()

    if (planError || !planData) {
      return NextResponse.json({ success: false, error: 'Plan tidak ditemukan' }, { status: 404 })
    }

    const { data: activeSubscriptions, error: subsError } = await supabase
      .from('user_subscriptions')
      .select('id')
      .eq('plan_id', plan_id)
      .eq('status', 'active')

    if (subsError) {
      logger.error('[DeletePlan] Error checking active subscriptions:', subsError)
      return NextResponse.json({ success: false, error: 'Gagal memeriksa langganan aktif' }, { status: 500 })
    }

    if (activeSubscriptions && activeSubscriptions.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Tidak dapat menghapus plan "${planData.name}" karena masih memiliki ${activeSubscriptions.length} langganan aktif`
        },
        { status: 400 }
      )
    }

    const { error: deleteError } = await supabase
      .from('subscription_plans')
      .delete()
      .eq('id', plan_id)

    if (deleteError) {
      logger.error('[DeletePlan] Error deleting plan:', deleteError)
      return NextResponse.json({ success: false, error: 'Gagal menghapus plan' }, { status: 500 })
    }

    const activityLogger = new ActivityLogger(request)
    await activityLogger.log({
      user_id: user.id,
      action: ActivityTypes.ADMIN_ACTION,
      resource_type: ResourceTypes.SUBSCRIPTION,
      resource_id: String(plan_id),
      description: 'Super admin deleted subscription plan',
      metadata: { action: 'delete_plan', plan_name: planData.name, plan_slug: planData.slug }
    })

    return NextResponse.json({
      success: true,
      message: `Plan "${planData.name}" berhasil dihapus`
    })
  } catch (error) {
    logger.error('[DeletePlan] API error:', error)
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
