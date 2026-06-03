import { apiInstance } from '@/lib/axios'

interface ApiResponse {
  success?: boolean
  message?: string
  error?: string
}

export interface UserDetail {
  id: string
  user_id: string
  email: string
  full_name: string
  phone?: string
  company_name?: string
  avatar_url?: string
  balance: number
  total_spent: number
  created_at: string
  updated_at: string
  subscription: {
    id?: string
    plan_name: string
    plan_slug: string
    price?: number
    billing_cycle?: string
    features?: string[]
    status: string
    current_period_start?: string
    current_period_end?: string
    auto_renew?: boolean
    is_trial: boolean
    trial_started_at?: string
    trial_ends_at?: string
    converted_from_trial?: boolean
    next_billing_date?: string
    payment_failure_count?: number
    subscription_created_at?: string
  }
  bots: Array<{
    id: string
    name: string
    username: string
    status: string
    webhook_url?: string
    created_at: string
    last_activity_at?: string
    updated_at: string
  }>
  products: Array<{
    id: string
    name: string
    price: number
    stock_quantity: number
    variants: Array<{
      id: string
      name: string
      price: number
      stock_quantity: number
    }>
  }>
  products_total: number
  usage: {
    total_transactions: number
    total_revenue: number
    transactions_this_month: number
    revenue_this_month: number
  }
}

type SuspendAction = 'suspend' | 'unsuspend'
type TrialAction = 'activate' | 'deactivate'

type UserUpdatePayload = {
  fullName?: string
  email?: string
  password?: string
}

type TrialManagementPayload = {
  userId: string
  action: TrialAction
  planSlug: string
}

type BrandingSettingsPayload = {
  site_name?: string
  site_description?: string
  logo_url?: string
  favicon_url?: string
  primary_color?: string
}

const USER_ACTION_ENDPOINTS = {
  suspend: '/api/super-admin/users/suspend',
  delete: '/api/super-admin/users/delete',
  update: '/api/super-admin/users/update',
  changePlan: '/api/super-admin/users/change-plan',
  extendTrial: '/api/super-admin/users/extend-trial',
  trialManagement: '/api/super-admin/users/trial-management',
  resetPassword: '/api/super-admin/users/reset-password',
  forceCompletePayment: '/api/super-admin/payments/force-complete',
  branding: '/api/super-admin/settings/branding',
} as const

function ensureNoError(data: ApiResponse): void {
  if (data.error) {
    throw new Error(data.error)
  }
}

function resolveMessage(data: ApiResponse, fallback: string): string {
  return data.message ?? fallback
}

export async function fetchUserDetail(userId: string): Promise<UserDetail> {
  const { data } = await apiInstance.get<UserDetail>(`/api/super-admin/users/${userId}/detail`)

  return data
}

export async function suspendUser(userId: string, action: SuspendAction): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.suspend, { userId, action })

  ensureNoError(data)
  return resolveMessage(data, `User berhasil ${action === 'suspend' ? 'di-suspend' : 'di-unsuspend'}`)
}

export async function deleteUser(userId: string): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.delete, { userId })

  ensureNoError(data)
  return resolveMessage(data, 'User berhasil dihapus')
}

export async function updateUser(
  userId: string,
  authUserId: string,
  updates: UserUpdatePayload
): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.update, {
    userId,
    authUserId,
    ...updates,
  })

  ensureNoError(data)
  return resolveMessage(data, 'User berhasil diupdate')
}

export async function changePlan(userId: string, planSlug: string): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.changePlan, {
    userId,
    planSlug,
  })

  ensureNoError(data)
  return resolveMessage(data, 'Plan berhasil diubah')
}

export async function extendTrial(userId: string, days: number): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.extendTrial, { userId, days })

  ensureNoError(data)
  return resolveMessage(data, 'Trial berhasil diperpanjang')
}

export async function manageTrial(payload: TrialManagementPayload): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.trialManagement, payload)

  ensureNoError(data)
  return resolveMessage(
    data,
    `Trial berhasil ${payload.action === 'activate' ? 'diaktifkan' : 'dinonaktifkan'}`
  )
}

export async function resetUserPassword(userId: string): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.resetPassword, { userId })

  ensureNoError(data)
  return resolveMessage(data, 'Password reset email terkirim')
}

export async function forceCompletePayment(paymentId: string, notes?: string): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.forceCompletePayment, {
    paymentId,
    notes,
  })

  ensureNoError(data)
  return resolveMessage(data, 'Payment berhasil di-complete')
}

export async function updateBrandingSettings(settings: BrandingSettingsPayload): Promise<string> {
  const { data } = await apiInstance.post<ApiResponse>(USER_ACTION_ENDPOINTS.branding, settings)

  ensureNoError(data)
  return resolveMessage(data, 'Branding settings berhasil diupdate')
}
