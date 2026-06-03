import type { QueryClient } from '@tanstack/react-query'

export const INVENTORY_SYNC_EVENT = 'inventory-sync'
export const INVENTORY_SYNC_TIMESTAMP_KEY = 'inventory-sync-ts'

const INVENTORY_QUERY_ROOTS = [
  ['products'],
  ['variants'],
  ['stock'],
  ['digital-products'],
  ['stores']
] as const

export async function invalidateInventoryQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all(
    INVENTORY_QUERY_ROOTS.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey })
    )
  )
}

export function emitInventorySync(source: string): void {
  if (typeof window === 'undefined') {
    return
  }

  const timestamp = Date.now()
  try {
    window.localStorage.setItem(INVENTORY_SYNC_TIMESTAMP_KEY, String(timestamp))
  } catch {
  }

  window.dispatchEvent(
    new CustomEvent(INVENTORY_SYNC_EVENT, {
      detail: {
        source,
        timestamp
      }
    })
  )
}

export function getLastInventorySyncTimestamp(): number {
  if (typeof window === 'undefined') {
    return 0
  }

  try {
    const raw = window.localStorage.getItem(INVENTORY_SYNC_TIMESTAMP_KEY)
    if (!raw) {
      return 0
    }

    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : 0
  } catch {
    return 0
  }
}