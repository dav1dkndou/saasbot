import type { MetadataRoute } from 'next'
import { createServiceRoleSupabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

interface StoreBotRow {
  slug: string | null
  updated_at: string
}

interface StoreRow {
  id: string
  updated_at: string
  bots: StoreBotRow[] | StoreBotRow | null
}

const DEFAULT_BASE_URL = 'https://runcubes.obscuralab.online'
const STORES_CACHE_TTL_MS = 5 * 60 * 1000

type StoresCacheEntry = {
  value: StoreRow[] | null
  expiresAt: number
}

let storesCache: StoresCacheEntry | null = null

const getBaseUrl = () => process.env.NEXT_PUBLIC_APP_URL || DEFAULT_BASE_URL

const getStaticPages = (baseUrl: string): MetadataRoute.Sitemap => {
  const now = new Date()

  return [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1
    },
    {
      url: `${baseUrl}/store`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.8
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.3
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.3
    },
    {
      url: `${baseUrl}/cookies`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.3
    }
  ]
}

const resolveFirstBot = (bots: StoreRow['bots']): StoreBotRow | null => {
  if (!bots) {
    return null
  }

  if (Array.isArray(bots)) {
    return bots[0] || null
  }

  return bots
}

const mapStoreRowsToPages = (stores: StoreRow[] | null | undefined, baseUrl: string): MetadataRoute.Sitemap => {
  if (!stores?.length) {
    return []
  }

  return stores
    .map((store) => {
      const bot = resolveFirstBot(store.bots)

      if (!bot?.slug) {
        return null
      }

      return {
        url: `${baseUrl}/store/${bot.slug}`,
        lastModified: new Date(
          Math.max(new Date(store.updated_at).getTime(), new Date(bot.updated_at).getTime())
        ),
        changeFrequency: 'weekly' as const,
        priority: 0.6
      }
    })
    .filter((page): page is NonNullable<typeof page> => page !== null)
}

const fetchActiveStores = async (): Promise<StoreRow[] | null> => {
  if (storesCache && storesCache.expiresAt > Date.now()) {
    return storesCache.value
  }

  const supabase = createServiceRoleSupabase()

  const { data } = await supabase
    .from('stores')
    .select(
      `
        id,
        updated_at,
        bots!inner (
          slug,
          updated_at
        )
      `
    )
    .eq('status', 'active')
    .eq('bots.status', 'active')
    .not('bots.slug', 'is', null)
    .limit(1000)

  const stores = (data as StoreRow[] | null) || null

  storesCache = {
    value: stores,
    expiresAt: Date.now() + STORES_CACHE_TTL_MS
  }

  return stores
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getBaseUrl()
  const staticPages = getStaticPages(baseUrl)

  try {
    const stores = await fetchActiveStores()
    const storePages = mapStoreRowsToPages(stores, baseUrl)

    return [...staticPages, ...storePages]
  } catch {
    return staticPages
  }
}
