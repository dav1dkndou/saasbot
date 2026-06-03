import { RefreshCw } from 'lucide-react'
import { GuardState } from '../types'

interface LoadingStateProps {
  state: GuardState
}

const LOADING_COPY = {
  initial: {
    title: 'Initializing...',
    subtitle: 'Setting up your super admin panel',
  },
  active: {
    title: 'Loading...',
    subtitle: 'Please wait while we prepare your workspace',
  },
} as const

export function LoadingState({ state }: LoadingStateProps) {
  const content = state === 'loading' ? LOADING_COPY.initial : LOADING_COPY.active

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 flex items-center justify-center">
      <div className="text-center space-y-4">
        <RefreshCw className="w-8 h-8 text-blue-400 animate-spin mx-auto" />
        <div>
          <p className="text-white text-lg font-medium">{content.title}</p>
          <p className="text-slate-400 text-sm mt-1">{content.subtitle}</p>
        </div>
      </div>
    </div>
  )
}
