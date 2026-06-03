import { createServiceRoleSupabase } from '@/lib/supabase'

const DEFAULT_PAGE = 1
const DEFAULT_SIZE = 25
const BOT_SELECT_FIELDS = 'id,username,name,status,webhook_url,last_activity_at,created_at'
const BOTS_CACHE_TTL_MS = 60 * 1000

type SortDirection = 'asc' | 'desc'

export interface BotsFilter {
  status?: string
  activity?: string
  page?: number
  size?: number
  sort?: string
  dir?: SortDirection
}

export interface Bot {
  id: string
  username: string
  name: string
  status: string
  webhook_url: string | null
  last_activity_at: string | null
  created_at: string
}

export interface BotsData {
  bots: Bot[]
  total: number
  page: number
  size: number
}

type BotsCacheEntry = {
  data: BotsData
  expiresAt: number
}

const botsCache = new Map<string, BotsCacheEntry>()
const pendingBotsRequests = new Map<string, Promise<BotsData>>()

function normalizeFilter(filter: BotsFilter) {
  return {
    status: filter.status && filter.status !== 'all' ? filter.status : undefined,
    activity: filter.activity,
    sort: filter.sort,
    dir: filter.dir ?? 'asc',
    page: filter.page ?? DEFAULT_PAGE,
    size: filter.size ?? DEFAULT_SIZE,
  }
}

function createCacheKey(filter: ReturnType<typeof normalizeFilter>) {
  return JSON.stringify(filter)
}

export async function fetchServerBots(filter: BotsFilter = {}): Promise<BotsData> {
  const normalized = normalizeFilter(filter)
  const cacheKey = createCacheKey(normalized)
  const now = Date.now()

  const cached = botsCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.data
  }

  const pending = pendingBotsRequests.get(cacheKey)
  if (pending) {
    return pending
  }

  const request = (async (): Promise<BotsData> => {
    const supabase = createServiceRoleSupabase()
    const fromIndex = (normalized.page - 1) * normalized.size
    const toIndex = fromIndex + normalized.size - 1

    let dataQuery = supabase.from('bots').select(BOT_SELECT_FIELDS)
    let countQuery = supabase.from('bots').select('*', { count: 'exact', head: true })

    if (normalized.status) {
      dataQuery = dataQuery.eq('status', normalized.status)
      countQuery = countQuery.eq('status', normalized.status)
    }

    if (normalized.activity) {
      dataQuery = dataQuery.gte('last_activity_at', normalized.activity)
      countQuery = countQuery.gte('last_activity_at', normalized.activity)
    }

    if (normalized.sort) {
      dataQuery = dataQuery.order(normalized.sort, { ascending: normalized.dir === 'asc' })
    }

    const { data, error: dataError } = await dataQuery.range(fromIndex, toIndex)
    if (dataError) {
      throw dataError
    }

    const { count, error: countError } = await countQuery
    if (countError) {
      throw countError
    }

    const resolvedData: BotsData = {
      bots: data ?? [],
      total: count ?? 0,
      page: normalized.page,
      size: normalized.size,
    }

    botsCache.set(cacheKey, {
      data: resolvedData,
      expiresAt: Date.now() + BOTS_CACHE_TTL_MS,
    })

    return resolvedData
  })()

  pendingBotsRequests.set(cacheKey, request)

  try {
    return await request
  } finally {
    pendingBotsRequests.delete(cacheKey)
  }
}
