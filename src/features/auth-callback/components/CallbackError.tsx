'use client'

import { useRouter } from 'next/navigation'

interface CallbackErrorProps {
  message: string
}

const LOGIN_PATH = '/auth/login'

export function CallbackError({ message }: CallbackErrorProps) {
  const router = useRouter()

  const handleBackToLogin = () => {
    router.push(LOGIN_PATH)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
      <div className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl max-w-md w-full text-center">
        <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-white mb-4">Authentication Failed</h2>
        <p className="text-white/70 mb-6">{message}</p>
        <button
          type="button"
          onClick={handleBackToLogin}
          className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-2xl transition-all duration-300"
        >
          Back to Login
        </button>
      </div>
    </div>
  )
}
