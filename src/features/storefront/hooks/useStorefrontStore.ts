import { useQuery } from '@tanstack/react-query'
import { storefrontKeys } from '@/features/common'
import type { StorefrontData } from '@/services/storefront/types'

const FETCH_ERROR_MESSAGE = 'Failed to fetch store'
const STOREFRONT_ENDPOINT = '/api/storefront'

interface StorefrontStoreResponse extends StorefrontData {
  success: boolean
  error?: string
}

function normalizeSlug(slug: string): string {
  const normalizedSlug = slug.trim()
  if (!normalizedSlug) {
    throw new Error('slug is required')
  }

  return normalizedSlug
}

async function fetchStorefrontStore(slug: string): Promise<StorefrontStoreResponse> {
  const normalizedSlug = normalizeSlug(slug)
  const response = await fetch(`${STOREFRONT_ENDPOINT}/${encodeURIComponent(normalizedSlug)}`)
  const data = (await response.json()) as StorefrontStoreResponse

  if (!response.ok || !data.success) {
    throw new Error(data.error || FETCH_ERROR_MESSAGE)
  }

  return data
}

export function useStorefrontStore(slug: string) {
  const normalizedSlug = slug.trim()

  return useQuery({
    queryKey: storefrontKeys.detail(normalizedSlug),
    queryFn: () => fetchStorefrontStore(normalizedSlug),
    enabled: Boolean(normalizedSlug)
  })
}
