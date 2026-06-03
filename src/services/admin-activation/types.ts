export type BotId = string
export type BotToken = string
export type TelegramId = string
export type TelegramUsername = string
export type ActivationCode = string
export type ActivationError = string

export interface AdminFeatureFlags {
  notifications: boolean
  broadcast: boolean
  stockManagement: boolean
  orderManagement: boolean
  customerManagement: boolean
  transactionManagement: boolean
  analytics: boolean
}

export interface BaseActivationResult {
  success: boolean
  error?: ActivationError
}

export interface AdminActivationConfig {
  adminTelegramId: TelegramId
  adminName: string
  features: AdminFeatureFlags
}

export interface GenerateCodeParams {
  bot_id: BotId
  bot_token: BotToken
  config: AdminActivationConfig
}

export interface GenerateCodeResult extends BaseActivationResult {
  activation_code?: ActivationCode
  admin_telegram_id?: TelegramId
  admin_name?: string
  bot_username?: string
  expires_in?: string
  instructions?: Record<string, string>
}

export interface ValidateCodeParams {
  activation_code: ActivationCode
  telegram_id: TelegramId
  telegram_username?: TelegramUsername
  bot_token: BotToken
}

export interface ValidateCodeResult extends BaseActivationResult {
  message?: string
  admin_name?: string
  features?: AdminFeatureFlags
  activated_at?: string
}
