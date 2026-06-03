export type WebhookSyncStatus = 'synced' | 'already_set' | 'failed'

export interface CheckWebhookStats {
  total: number
  synced: number
  needsSync: number
  noWebhook: number
}

export interface CheckWebhookBot {
  id: string
  name: string
  username: string
  dbWebhookUrl: string | null
  telegramWebhookUrl: string | null
  isSynced: boolean
  needsSync: boolean
  pendingUpdates: number
}

export interface WebhookSyncResult {
  botId: string
  botName: string
  status: WebhookSyncStatus
  webhookUrl?: string
  error?: string
}

export interface SyncStats {
  total: number
  synced: number
  alreadySet: number
  failed: number
}

export interface SyncWebhooksResponse {
  success: boolean
  message: string
  stats: SyncStats
  results: WebhookSyncResult[]
}

export interface CheckWebhooksResponse {
  success: boolean
  stats: CheckWebhookStats
  bots: CheckWebhookBot[]
}
