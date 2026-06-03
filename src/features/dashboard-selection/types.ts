export const DASHBOARD_CHOICE_VALUES = ['user', 'admin'] as const

export type DashboardChoice = (typeof DASHBOARD_CHOICE_VALUES)[number]

export type DashboardRoute = '/dashboard' | '/super-admin'

export interface SuperAdminStatus {
  readonly id: string
  readonly status: string
  readonly email: string
}

export interface DashboardPreference {
  readonly choice: DashboardChoice
  readonly remember: boolean
}
