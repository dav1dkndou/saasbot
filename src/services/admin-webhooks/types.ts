export type BotId = string
export type BotName = string
export type BotUsername = string
export type TelegramToken = string
export type WebhookUrl = string
export type PendingUpdates = number
export type WebhookSyncStatus = 'synced' | 'already_set' | 'failed'

export interface WebhookInfo {
  url: WebhookUrl
  pendingUpdates: PendingUpdates
}

export interface WebhookStatusBot {
  id: BotId
  name: BotName
  username: BotUsername
  dbWebhookUrl: WebhookUrl | null
  telegramWebhookUrl: WebhookUrl | null
  isSynced: boolean
  needsSync: boolean
  pendingUpdates: PendingUpdates
}

export interface WebhookStatusStats {
  total: number
  synced: number
  needsSync: number
  noWebhook: number
}

export interface WebhookStatusResult {
  success: true
  stats: WebhookStatusStats
  bots: WebhookStatusBot[]
}

export interface WebhookSyncResult {
  botId: BotId
  botName: BotName
  status: WebhookSyncStatus
  webhookUrl?: WebhookUrl
  error?: string
}

export interface WebhookSyncStats {
  total: number
  synced: number
  alreadySet: number
  failed: number
}

export interface WebhookSyncResponse {
  success: true
  message: string
  stats: WebhookSyncStats
  results: WebhookSyncResult[]
}
