import { apiInstance } from '@/lib/axios'
import {
  normalizePlanLimits,
  validateAndNormalizePlanPayload,
  validatePlanId,
} from '@/features/super-admin/modules/subscriptions/lib/validation'

export interface PlanLimits {
  max_bots?: number
  max_products?: number
  max_transactions_per_month?: number
  bots?: number
  transactions?: number
  stores?: number
}

export interface SubscriptionPlan {
  id: string
  name: string
  slug: string
  price: number
  billing_cycle: 'monthly' | 'yearly' | 'permanent'
  features: string[]
  limits: PlanLimits
  is_active: boolean
  created_at: string
  annual_price?: number
  annual_discount_percentage?: number
  has_annual_option?: boolean
  plan_tier?: number
  trial_days?: number
  platform_fee_percentage: number
  is_permanent: boolean
  can_withdraw: boolean
  can_auto_renew: boolean
  description?: string
  badge_color: string
  sort_order: number
}

export interface UpdatePlanPayload {
  plan_id: string
  name?: string
  slug?: string
  price?: number
  billing_cycle?: 'monthly' | 'yearly' | 'permanent'
  features?: string[]
  limits?: PlanLimits
  is_active?: boolean
  annual_price?: number
  annual_discount_percentage?: number
  has_annual_option?: boolean
  plan_tier?: number
  trial_days?: number
  platform_fee_percentage?: number
  is_permanent?: boolean
  can_withdraw?: boolean
  can_auto_renew?: boolean
  description?: string
  badge_color?: string
  sort_order?: number
}

export interface CreatePlanPayload {
  name: string
  slug: string
  price: number
  billing_cycle: 'monthly' | 'yearly' | 'permanent'
  features?: string[]
  limits?: PlanLimits
  is_active?: boolean
  platform_fee_percentage?: number
  is_permanent?: boolean
  can_withdraw?: boolean
  can_auto_renew?: boolean
  description?: string
  badge_color?: string
  sort_order?: number
}

type PlanActionPayload = UpdatePlanPayload | CreatePlanPayload

const SUBSCRIPTION_PLAN_ENDPOINTS = {
  list: '/api/super-admin/subscriptions/plans',
  update: '/api/super-admin/subscriptions/update-plan',
  remove: '/api/super-admin/subscriptions/delete-plan',
  create: '/api/super-admin/subscriptions/create-plan',
  changeUser: '/api/super-admin/subscriptions/change-user',
} as const

function preparePlanPayload(payload: PlanActionPayload, isUpdate: boolean): Record<string, unknown> {
  const withNormalizedLimits = {
    ...payload,
    limits: payload.limits ? normalizePlanLimits(payload.limits) : payload.limits,
  }

  const normalized = validateAndNormalizePlanPayload(withNormalizedLimits, { isUpdate })
  if (!normalized.ok) {
    throw new Error(normalized.error)
  }

  return normalized.data
}

export async function fetchSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const response = await apiInstance.get<SubscriptionPlan[]>(SUBSCRIPTION_PLAN_ENDPOINTS.list)
  return response.data
}

export async function updatePlan(payload: UpdatePlanPayload): Promise<SubscriptionPlan> {
  const normalizedPayload = preparePlanPayload(payload, true)

  const response = await apiInstance.post<SubscriptionPlan>(SUBSCRIPTION_PLAN_ENDPOINTS.update, {
    ...normalizedPayload,
    plan_id: payload.plan_id,
    annual_price: payload.annual_price,
    annual_discount_percentage: payload.annual_discount_percentage,
    has_annual_option: payload.has_annual_option,
    plan_tier: payload.plan_tier,
    trial_days: payload.trial_days,
  })

  return response.data
}

export async function deletePlan(planId: string): Promise<void> {
  const planIdValidation = validatePlanId(planId)
  if (!planIdValidation.ok) {
    throw new Error(planIdValidation.error)
  }

  await apiInstance.delete(SUBSCRIPTION_PLAN_ENDPOINTS.remove, {
    data: { plan_id: planId },
  })
}

export async function createPlan(payload: CreatePlanPayload): Promise<SubscriptionPlan> {
  const normalizedPayload = preparePlanPayload(payload, false)
  const response = await apiInstance.post<SubscriptionPlan>(
    SUBSCRIPTION_PLAN_ENDPOINTS.create,
    normalizedPayload
  )

  return response.data
}

export interface ChangeUserSubscriptionResponse {
  success: boolean
  message: string
  updated_user: {
    id: string
    subscription_plan: string
    assigned_plan_slug: string
    subscription_status: string
    subscription_expires_at: string | null
  }
}

export async function changeUserSubscription(payload: {
  profile_id: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
}): Promise<ChangeUserSubscriptionResponse> {
  const response = await apiInstance.post<ChangeUserSubscriptionResponse>(
    SUBSCRIPTION_PLAN_ENDPOINTS.changeUser,
    payload
  )

  return response.data
}
