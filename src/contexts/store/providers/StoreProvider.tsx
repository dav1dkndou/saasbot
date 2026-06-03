import { createContext, useMemo, type ReactNode } from 'react'
import { useFetchStore } from '../hooks/useFetchStore'
import type { StoreContextType } from '@/features/store'

export const StoreContext = createContext<StoreContextType | undefined>(undefined)

interface StoreProviderProps {
    children: ReactNode
    slug: string
}

export function StoreProvider({
    children,
    slug
}: StoreProviderProps) {
    const { storeData, isLoading: loading, error, refetch } = useFetchStore(slug)

    const value = useMemo<StoreContextType>(
        () => ({
            storeData,
            loading,
            error,
            refetch
        }),
        [storeData, loading, error, refetch]
    )

    return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}