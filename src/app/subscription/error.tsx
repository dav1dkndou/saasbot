'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { Gem, RotateCcw, House } from 'lucide-react'

export default function SubscriptionError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Subscription error:', error)
  }, [error])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center px-4">
      <div className="text-center max-w-md mx-auto">
        <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8">
          <div className="flex items-center justify-center mb-6">
            <div className="bg-gradient-to-br from-purple-500 to-pink-600 w-16 h-16 rounded-2xl flex items-center justify-center">
              <Gem className="w-8 h-8 text-white" />
            </div>
          </div>

          <h1 className="text-2xl font-bold text-white mb-4">
            Gagal Memuat Subscription
          </h1>

          <p className="text-white/70 mb-6">
            Terjadi kesalahan saat memuat halaman subscription.
            Silakan coba lagi.
          </p>

          {process.env.NODE_ENV === 'development' && (
            <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-4 mb-6 text-left">
              <p className="text-red-300 text-sm font-mono break-all">
                {error.message}
              </p>
              {error.digest && (
                <p className="text-red-300 text-xs mt-2">Digest: {error.digest}</p>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={reset}
              className="flex items-center justify-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all duration-300"
            >
              <RotateCcw className="w-4 h-4" />
              Coba Lagi
            </button>

            <Link href="/dashboard" className="flex items-center justify-center gap-2 bg-slate-700/50 border border-slate-600/50 text-white px-6 py-3 rounded-xl font-semibold hover:bg-slate-700/70 transition-all duration-300 w-full sm:w-auto">
              <House className="w-4 h-4" />
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
