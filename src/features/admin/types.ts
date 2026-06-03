export interface AdminFeatureFlags {
  notifications: boolean
  broadcast: boolean
  stockManagement: boolean
  orderManagement: boolean
  customerManagement: boolean
  transactionManagement: boolean
  analytics: boolean
}

export interface AdminActivationConfig {
  adminTelegramId: string
  adminName: string
  features: AdminFeatureFlags
}

export interface GenerateAdminCodeParams {
  bot_id: string
  bot_token: string
  config: AdminActivationConfig
}

export interface GenerateAdminCodeResponse {
  activation_code: string
}
