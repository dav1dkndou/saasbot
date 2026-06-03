export type IsoDateTimeString = string
export type BillingCycle = 'monthly' | 'yearly'
export type PlanLimits = Record<string, unknown>

export interface SubscriptionPlan {
  id: string
  name: string
  slug: string
  price: number
  billing_cycle: BillingCycle
  features: string[]
  limits: PlanLimits
  is_active: boolean
  created_at: IsoDateTimeString
  trial_days: number
  is_permanent: boolean
  platform_fee_percentage: number
  description: string | null
  badge_color: string
}

export interface GetPlansParams {
  forceRefresh?: boolean
}
