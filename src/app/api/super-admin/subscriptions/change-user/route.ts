import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '../../_utils'
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import { serverCache } from '@/lib/server-cache'
import { validateSubscriptionAssignment } from '@/features/super-admin/modules/subscriptions/lib/validation'

type ChangeUserSubscriptionBody = {
  profile_id?: string
  subscription_plan?: string
  subscription_status?: string
  subscription_expires_at?: string | null
  [key: string]: unknown
}

const nowIso = (): string => new Date().toISOString()

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv, user } = await assertSuperAdmin(request)
    const body = (await request.json()) as ChangeUserSubscriptionBody
    const { profile_id, subscription_plan, subscription_status, subscription_expires_at } = body

    if (!profile_id) return NextResponse.json({ success: false, error: 'profile_id required' }, { status: 400 })

    logger.dev('[Super-Admin] Changing user subscription:', { profile_id, subscription_plan, subscription_status })

    const basePlan = String(subscription_plan || '').split('_')[0].split('-')[0].toLowerCase()

    const { data: plan, error: planError } = await supabaseSrv
      .from('subscription_plans')
      .select('*')
      .eq('slug', subscription_plan)
      .single()

    if (planError || !plan) {
      logger.error('[Super-Admin] Plan not found:', subscription_plan, planError)
      return NextResponse.json({ 
        success: false,
        error: `Plan not found: ${subscription_plan}. Please check if the plan exists in subscription_plans table.` 
      }, { status: 400 })
    }

    const assignmentValidation = validateSubscriptionAssignment({
      subscriptionStatus: subscription_status,
      subscriptionPlan: subscription_plan,
      planIsActive: Boolean(plan.is_active)
    })

    if (!assignmentValidation.ok) {
      return NextResponse.json({ success: false, error: assignmentValidation.error }, { status: 400 })
    }

    logger.dev('[Super-Admin] Found plan:', { id: plan.id, name: plan.name, slug: plan.slug, is_active: plan.is_active })

    const { data: profile, error: profileError } = await supabaseSrv
      .from('profiles')
      .select('user_id')
      .eq('id', profile_id)
      .single()

    if (profileError || !profile) {
      logger.error('[Super-Admin] Profile not found:', profile_id, profileError)
      return NextResponse.json({ success: false, error: 'Profile not found' }, { status: 404 })
    }

    const authUserId = profile.user_id

    const now = nowIso()
    const expiresAt = subscription_expires_at || null

    const { data: existingSubscription, error: checkError } = await supabaseSrv
      .from('user_subscriptions')
      .select('id, status')
      .eq('user_id', profile_id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (checkError) {
      logger.error('[Super-Admin] Failed to check existing subscription:', checkError)
      throw checkError
    }

    let subscriptionError

    if (existingSubscription) {
      logger.dev('[Super-Admin] Updating existing subscription:', existingSubscription.id)
      const { error } = await supabaseSrv
        .from('user_subscriptions')
        .update({
          plan_id: plan.id,
          status: subscription_status,
          current_period_end: expiresAt,
          updated_at: now,
          is_trial: false,
          trial_ends_at: null
        })
        .eq('id', existingSubscription.id)

      subscriptionError = error
    } else {
      logger.dev('[Super-Admin] Creating new subscription for user:', profile_id)

      let periodEnd = expiresAt
      if (subscription_status === 'active' && !periodEnd && plan.is_permanent) {
        const farFuture = new Date()
        farFuture.setFullYear(farFuture.getFullYear() + 100)
        periodEnd = farFuture.toISOString()
      } else if (subscription_status === 'active' && !periodEnd) {
        const oneMonthLater = new Date()
        oneMonthLater.setMonth(oneMonthLater.getMonth() + 1)
        periodEnd = oneMonthLater.toISOString()
      }

      const { error } = await supabaseSrv
        .from('user_subscriptions')
        .insert({
          user_id: profile_id,
          plan_id: plan.id,
          status: subscription_status,
          current_period_start: now,
          current_period_end: periodEnd,
          is_trial: false,
          trial_ends_at: null,
          auto_renew: plan.can_auto_renew || false,
          created_at: now,
          updated_at: now
        })

      subscriptionError = error
    }

    if (subscriptionError) {
      logger.error('[Super-Admin] Failed to update user_subscriptions:', subscriptionError)
      throw subscriptionError
    }

    const { error: profileUpdateError } = await supabaseSrv
      .from('profiles')
      .update({
        subscription_plan: basePlan,
        subscription_status,
        subscription_expires_at: expiresAt,
        updated_at: now
      })
      .eq('id', profile_id)

    if (profileUpdateError) {
      logger.error('[Super-Admin] Failed to update profiles (non-critical):', profileUpdateError)
    }

    const cacheKey = `subscription:status:${authUserId}`
    const limitsCacheKey = `subscription:limits:${authUserId}`
    await Promise.all([serverCache.delete(cacheKey), serverCache.delete(limitsCacheKey)])
    logger.dev('[Super-Admin] Invalidated cache for user:', authUserId)

    const activityLogger = new ActivityLogger(request)
    await activityLogger.log({
      user_id: user.id,
      action: ActivityTypes.SUBSCRIPTION_UPGRADE,
      resource_type: ResourceTypes.USER,
      resource_id: profile_id,
      description: 'Super admin changed user subscription',
      metadata: { 
        action: 'change_user_subscription',
        plan_name: plan.name,
        plan_slug: plan.slug,
        ...body 
      }
    })

    logger.dev('[Super-Admin] Successfully updated user subscription')

    return NextResponse.json({ 
      success: true,
      message: 'User subscription updated successfully. Cache invalidated.',
      plan: {
        name: plan.name,
        slug: plan.slug,
        limits: plan.limits
      },
      updated_user: {
        id: profile_id,
        subscription_plan: basePlan,
        assigned_plan_slug: plan.slug,
        subscription_status,
        subscription_expires_at: expiresAt
      }
    })
  } catch (e) {
    logger.error('[Super-Admin] Error changing user subscription:', e)
    if (e instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ success: false, error: String((e instanceof Error ? e.message : String(e)) || e) }, { status: 500 })
  }
}

