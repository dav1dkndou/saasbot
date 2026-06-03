import { useContext } from 'react'
import { StoreContext } from '../providers/StoreProvider'

const STORE_PROVIDER_ERROR = 'useStore must be used within a StoreProvider'

export function useStore() {
  const context = useContext(StoreContext)

  if (context === undefined) {
    throw new Error(STORE_PROVIDER_ERROR)
  }

  return context
}
