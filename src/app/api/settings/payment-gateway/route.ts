import { NextRequest, NextResponse } from 'next/server'
import { getActiveGateway } from '@/lib/payment-gateway'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type GatewayValue = string

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

const CACHE_TTL_MS = 30_000
const gatewayCache = new Map<string, CacheEntry<GatewayValue>>()
const inFlight = new Map<string, Promise<GatewayValue>>()

const getCached = (key: string): GatewayValue | null => {
  const entry = gatewayCache.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      gatewayCache.delete(key)
    }
    return null
  }
  return entry.data
}

const setCached = (key: string, data: GatewayValue) => {
  gatewayCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS
  })
}

const loadGateway = async (key: string): Promise<GatewayValue> => {
  const current = inFlight.get(key)
  if (current) {
    return current
  }

  const pending = getActiveGateway()
    .then(value => {
      const gateway = value || 'sakurupiah'
      setCached(key, gateway)
      return gateway
    })
    .catch(() => 'sakurupiah')
    .finally(() => {
      inFlight.delete(key)
    })

  inFlight.set(key, pending)
  return pending
}

export async function GET(_request: NextRequest) {
  const key = 'active-gateway'
  const cached = getCached(key)

  if (cached) {
    return NextResponse.json({ success: true, gateway: cached })
  }

  const gateway = await loadGateway(key)
  return NextResponse.json({ success: true, gateway })
}
