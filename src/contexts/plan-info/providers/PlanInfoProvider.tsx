'use client'

import { createContext, useMemo, type ReactNode } from 'react'
import { useFetchPlanInfo } from '../hooks/useFetchPlanInfo'
import type { PlanInfoContextType } from '@/features/profile/types'

export const PlanInfoContext = createContext<PlanInfoContextType | undefined>(undefined)

interface PlanInfoProviderProps {
    children: ReactNode
}

export function PlanInfoProvider({ children }: PlanInfoProviderProps) {
    const { planInfo, error, isLoading, refetch } = useFetchPlanInfo()

    const value = useMemo<PlanInfoContextType>(
        () => ({
            planInfo,
            loading: isLoading,
            error,
            refetch
        }),
        [planInfo, isLoading, error, refetch]
    )

    return <PlanInfoContext.Provider value={value}>{children}</PlanInfoContext.Provider>
}