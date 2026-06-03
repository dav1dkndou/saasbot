import { useMutation } from '@tanstack/react-query'
import { syncWebhooksOnStartup } from '../api/syncWebhooksOnStartup'
import type { SyncWebhooksResponse } from '../types'

const SYNC_WEBHOOKS_RETRY_COUNT = 0

const runWebhookSync = () => syncWebhooksOnStartup()

export function useSyncWebhooks() {
  return useMutation<SyncWebhooksResponse, Error>({
    mutationFn: runWebhookSync,
    retry: SYNC_WEBHOOKS_RETRY_COUNT
  })
}
