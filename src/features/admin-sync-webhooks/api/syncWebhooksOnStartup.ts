import { apiInstance } from '@/lib/axios'
import type { SyncWebhooksResponse } from '../types'

const SYNC_WEBHOOKS_ENDPOINT = '/api/admin/sync-webhooks'
const DEFAULT_SYNC_ERROR_MESSAGE = 'Failed to sync webhooks'

const assertSyncWebhooksSuccess = (payload: SyncWebhooksResponse) => {
  if (!payload.success) {
    throw new Error(payload.message || DEFAULT_SYNC_ERROR_MESSAGE)
  }
}

export async function syncWebhooksOnStartup(): Promise<SyncWebhooksResponse> {
  const { data } = await apiInstance.post<SyncWebhooksResponse>(SYNC_WEBHOOKS_ENDPOINT)

  assertSyncWebhooksSuccess(data)

  return data
}
