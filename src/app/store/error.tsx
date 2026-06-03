'use client'

import { useEffect } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { RefreshCw, Home, AlertTriangle } from 'lucide-react'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Log the error to an error reporting service
    console.error('Store directory error:', error)
  }, [error])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="text-center max-w-md mx-auto"
      >
        <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8">
          {/* Error Icon */}
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="bg-gradient-to-br from-red-500 to-red-600 w-16 h-16 rounded-2xl flex items-center justify-center">
              <AlertTriangle className="w-8 h-8 text-white" />
            </div>
          </div>
          
          <h1 className="text-2xl font-bold text-white mb-4">
            Oops! Terjadi Kesalahan
          </h1>
          
          <p className="text-white/70 mb-6">
            Maaf, terjadi kesalahan saat memuat direktori toko. 
            Silakan coba lagi atau kembali ke halaman utama.
          </p>
          
          {/* Error Details (Development) */}
          {process.env.NODE_ENV === 'development' && (
            <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-4 mb-6 text-left">
              <h3 className="text-red-400 font-semibold mb-2">Error Details:</h3>
              <p className="text-red-300 text-sm font-mono break-all">
                {error.message}
              </p>
              {error.digest && (
                <p className="text-red-300 text-xs mt-2">
                  Digest: {error.digest}
                </p>
              )}
            </div>
          )}
          
          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            <motion.button
              onClick={reset}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="flex items-center justify-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg hover:shadow-blue-500/25 transition-all duration-300 hover:from-blue-400 hover:to-blue-500"
            >
              <RefreshCw className="w-4 h-4" />
              Coba Lagi
            </motion.button>
            
            <Link href="/">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="flex items-center justify-center gap-2 bg-slate-700/50 border border-slate-600/50 text-white px-6 py-3 rounded-xl font-semibold hover:bg-slate-700/70 hover:border-slate-500/50 transition-all duration-300 w-full sm:w-auto"
              >
                <Home className="w-4 h-4" />
                Ke Beranda
              </motion.button>
            </Link>
          </div>
          
          {/* Help Text */}
          <p className="text-white/50 text-sm mt-6">
            Jika masalah terus berlanjut, silakan hubungi tim support kami.
          </p>
        </div>
      </motion.div>
    </div>
  )
}
