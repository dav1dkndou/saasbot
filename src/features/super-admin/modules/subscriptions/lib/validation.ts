export const BILLING_CYCLES = ['monthly', 'yearly', 'permanent'] as const
export const SUBSCRIPTION_STATUSES = ['active', 'cancelled', 'expired', 'suspended'] as const

export type BillingCycle = (typeof BILLING_CYCLES)[number]
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

export type NormalizedPlanLimits = {
  bots: number
  stores: number
  transactions: number
  max_bots: number
  max_products: number
  max_transactions_per_month: number
}

export type PlanPayloadInput = {
  name?: unknown
  slug?: unknown
  price?: unknown
  billing_cycle?: unknown
  features?: unknown
  limits?: unknown
  is_active?: unknown
  platform_fee_percentage?: unknown
  is_permanent?: unknown
  can_withdraw?: unknown
  can_auto_renew?: unknown
  description?: unknown
  badge_color?: unknown
  sort_order?: unknown
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function toInteger(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback
  }
  return fallback
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }
  return fallback
}

function toBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true
    if (value.toLowerCase() === 'false') return false
  }
  return fallback
}

function isValidHexColor(value: string): boolean {
  return /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(value)
}

export function normalizePlanLimits(raw: unknown): NormalizedPlanLimits {
  const limits = isObject(raw) ? raw : {}

  const bots = toInteger(limits.bots ?? limits.max_bots, 0)
  const stores = toInteger(limits.stores ?? limits.max_products, 0)
  const transactions = toInteger(limits.transactions ?? limits.max_transactions_per_month, 0)

  return {
    bots,
    stores,
    transactions,
    max_bots: bots,
    max_products: stores,
    max_transactions_per_month: transactions
  }
}

export function validateAndNormalizePlanPayload(
  input: PlanPayloadInput,
  options: { isUpdate: boolean }
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  const payload: Record<string, unknown> = {}

  if (!options.isUpdate || input.name !== undefined) {
    const name = String(input.name ?? '').trim()
    if (!name) return { ok: false, error: 'name is required' }
    payload.name = name
  }

  if (!options.isUpdate || input.slug !== undefined) {
    const slug = String(input.slug ?? '').toLowerCase().trim()
    if (!slug) return { ok: false, error: 'slug is required' }
    if (!/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/.test(slug)) {
      return { ok: false, error: 'slug format is invalid' }
    }
    payload.slug = slug
  }

  if (!options.isUpdate || input.price !== undefined) {
    const price = toInteger(input.price, -1)
    if (price < 0) return { ok: false, error: 'price must be >= 0' }
    payload.price = price
  }

  if (!options.isUpdate || input.billing_cycle !== undefined) {
    const billingCycle = String(input.billing_cycle ?? '').toLowerCase()
    if (!BILLING_CYCLES.includes(billingCycle as BillingCycle)) {
      return { ok: false, error: 'billing_cycle is invalid' }
    }
    payload.billing_cycle = billingCycle
  }

  if (input.features !== undefined || !options.isUpdate) {
    const features = Array.isArray(input.features)
      ? input.features.map((f) => String(f).trim()).filter(Boolean)
      : []

    if (!options.isUpdate && features.length === 0) {
      return { ok: false, error: 'at least one feature is required' }
    }

    if (input.features !== undefined || !options.isUpdate) {
      payload.features = features
    }
  }

  if (input.limits !== undefined || !options.isUpdate) {
    const normalizedLimits = normalizePlanLimits(input.limits)

    if (normalizedLimits.bots < 0 || normalizedLimits.stores < 0 || normalizedLimits.transactions < -1) {
      return { ok: false, error: 'limits contain invalid values' }
    }

    payload.limits = normalizedLimits
  }

  if (input.platform_fee_percentage !== undefined || !options.isUpdate) {
    const fee = toNumber(input.platform_fee_percentage, 0)
    if (fee < 0 || fee > 100) {
      return { ok: false, error: 'platform_fee_percentage must be between 0 and 100' }
    }
    payload.platform_fee_percentage = fee
  }

  if (input.badge_color !== undefined || !options.isUpdate) {
    const color = String(input.badge_color ?? '#6B7280').trim()
    if (!isValidHexColor(color)) {
      return { ok: false, error: 'badge_color must be a valid hex color' }
    }
    payload.badge_color = color
  }

  if (input.sort_order !== undefined || !options.isUpdate) {
    const sortOrder = toInteger(input.sort_order, 0)
    if (sortOrder < 0) {
      return { ok: false, error: 'sort_order must be >= 0' }
    }
    payload.sort_order = sortOrder
  }

  if (input.description !== undefined || !options.isUpdate) {
    payload.description = String(input.description ?? '').trim() || null
  }

  if (input.is_active !== undefined || !options.isUpdate) {
    payload.is_active = toBoolean(input.is_active, true)
  }

  if (input.is_permanent !== undefined || !options.isUpdate) {
    payload.is_permanent = toBoolean(input.is_permanent, false)
  }

  if (input.can_withdraw !== undefined || !options.isUpdate) {
    payload.can_withdraw = toBoolean(input.can_withdraw, true)
  }

  if (input.can_auto_renew !== undefined || !options.isUpdate) {
    payload.can_auto_renew = toBoolean(input.can_auto_renew, true)
  }

  return { ok: true, data: payload }
}

export function validatePlanId(planId: unknown): { ok: true } | { ok: false; error: string } {
  const id = String(planId ?? '').trim()
  if (!id) {
    return { ok: false, error: 'plan_id is required' }
  }
  return { ok: true }
}

export function validateSubscriptionAssignment(params: {
  subscriptionStatus: unknown;
  subscriptionPlan: unknown;
  planIsActive: boolean;
}): { ok: true } | { ok: false; error: string } {
  const status = String(params.subscriptionStatus ?? '').toLowerCase()
  if (!SUBSCRIPTION_STATUSES.includes(status as SubscriptionStatus)) {
    return { ok: false, error: 'subscription_status is invalid' }
  }

  const plan = String(params.subscriptionPlan ?? '').trim()
  if (!plan) {
    return { ok: false, error: 'subscription_plan is required' }
  }

  if (!params.planIsActive) {
    return { ok: false, error: 'Cannot assign an inactive subscription plan' }
  }

  return { ok: true }
}
