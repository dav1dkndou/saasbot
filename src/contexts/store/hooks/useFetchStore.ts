import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { fetchStore } from '@/features/store/api/fetchStore'
import type { StoreData } from '@/features/store/types'

const STORE_DATA_QUERY_KEY = 'store-data'

const toNullableStoreData = (value: StoreData | undefined) => value || null

export function useFetchStore(slug: string) {
  const { user } = useAuth()

  const {
    data: result,
    error,
    isLoading,
    refetch
  } = useQuery<StoreData, Error>({
    queryKey: [STORE_DATA_QUERY_KEY, user?.id, slug],
    queryFn: () => fetchStore(slug),
    enabled: !!user && !!slug,
    refetchOnMount: false
  })

  return {
    storeData: toNullableStoreData(result),
    error: error || null,
    isLoading,
    refetch
  }
}
