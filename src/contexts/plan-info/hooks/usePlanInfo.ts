'use client'

import { useContext } from 'react'
import { PlanInfoContext } from '../providers/PlanInfoProvider'

const PLAN_INFO_PROVIDER_ERROR = 'usePlanInfo must be used within a PlanInfoProvider'

export function usePlanInfo() {
  const context = useContext(PlanInfoContext)

  if (context === undefined) {
    throw new Error(PLAN_INFO_PROVIDER_ERROR)
  }

  return context
}
