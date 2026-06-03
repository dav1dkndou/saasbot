'use client'

import React from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, RefreshCw, Bug } from 'lucide-react'
import { toast } from 'sonner'
import { emergencyLogout } from '@/lib/auth-logout'
import { emergencySuperAdminLogout } from '@/lib/super-admin-session-cleanup'

const HTML_ERROR_KEYWORDS = ['unexpected token \u003c', '<!doctype', 'is not valid json'] as const
const AUTH_ERROR_KEYWORDS = ['authentication', 'unauthorized', 'login'] as const

function includesAnyKeyword(input: string, keywords: readonly string[]) {
  const normalized = input.toLowerCase()
  return keywords.some((keyword) => normalized.includes(keyword))
}

interface ErrorBoundaryState {
  hasError: boolean
  error?: Error
  isHtmlError?: boolean
  isAuthError?: boolean
}

interface ErrorBoundaryProps {
  children: React.ReactNode
  fallback?: React.ComponentType<{ error: Error; reset: () => void }>
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isHtmlError = includesAnyKeyword(error.message, HTML_ERROR_KEYWORDS)
    const isAuthError = includesAnyKeyword(error.message, AUTH_ERROR_KEYWORDS)

    return {
      hasError: true,
      error,
      isHtmlError,
      isAuthError
    }
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error(' [ErrorBoundary] Caught error:', {
      error: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack,
      isHtmlError: this.state.isHtmlError,
      isAuthError: this.state.isAuthError
    })

    if (this.state.isHtmlError) {
      toast.error('Server mengembalikan halaman web alih-alih data. Silakan refresh halaman.', {
        action: {
          label: 'Refresh',
          onClick: () => window.location.reload()
        }
      })
    } else if (this.state.isAuthError) {
      toast.error('Sesi Anda telah berakhir. Silakan login kembali.', {
        action: {
          label: 'Login',
          onClick: () => {
            if (window.location.pathname.startsWith('/super-admin')) {
              emergencySuperAdminLogout()
            } else {
              emergencyLogout()
            }
          }
        }
      })
    }
  }

  override render() {
    if (this.state.hasError) {
      const FallbackComponent = this.props.fallback || DefaultErrorFallback
      const resolvedError = this.state.error || new Error('Unknown error')
      return (
        <FallbackComponent
          error={resolvedError}
          reset={() => this.setState({ hasError: false, error: undefined })}
        />
      )
    }

    return this.props.children
  }
}

function DefaultErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="min-h-[400px] bg-gradient-to-br from-slate-800/50 to-red-900/20 flex items-center justify-center p-6 rounded-2xl border border-slate-700/50 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-20 -right-20 w-40 h-40 bg-red-500/10 rounded-full blur-2xl animate-pulse" />
        <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-orange-500/10 rounded-full blur-2xl animate-pulse" />
      </div>

      <div className="relative z-10 text-center max-w-md mx-auto">
        <motion.div
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5 }}
          className="mb-6"
        >
          <motion.div
            animate={{
              rotate: [0, 5, -5, 0],
            }}
            transition={{
              duration: 2,
              repeat: Infinity,
            }}
            className="inline-block"
          >
            <div className="relative">
              <AlertTriangle className="w-16 h-16 text-red-400 mx-auto" />
              <motion.div
                className="absolute -top-1 -right-1 w-4 h-4 bg-orange-400 rounded-full flex items-center justify-center"
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
              >
                <Bug className="w-2 h-2 text-white" />
              </motion.div>
            </div>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="mb-6"
        >
          <h3 className="text-xl font-bold text-white mb-2">
            Terjadi Kesalahan
          </h3>
          <p className="text-slate-300 text-sm mb-3">
            Komponen ini mengalami masalah yang tidak terduga.
          </p>

          {process.env.NODE_ENV === 'development' && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-left mb-4">
              <p className="text-red-300 text-xs font-mono break-all">
                {error.message}
              </p>
            </div>
          )}
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.4 }}
        >
          <motion.button
            onClick={reset}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 px-4 py-2 bg-red-500/20 text-red-300 rounded-lg border border-red-500/30 hover:bg-red-500/30 hover:border-red-500/50 transition-all duration-200 mx-auto"
          >
            <RefreshCw className="w-4 h-4" />
            Coba Lagi
          </motion.button>
        </motion.div>
      </div>
    </div>
  )
}

export function CompactErrorFallback({ reset }: { error?: Error; reset: () => void }) {
  return (
    <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-lg text-center">
      <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-2" />
      <p className="text-red-300 text-sm mb-3">Terjadi kesalahan</p>
      <button
        onClick={reset}
        className="text-xs px-3 py-1 bg-red-500/20 text-red-300 rounded border border-red-500/30 hover:bg-red-500/30 transition-colors"
      >
        Coba Lagi
      </button>
    </div>
  )
}

export function useErrorBoundary() {
  const [error, setError] = React.useState<Error | null>(null)

  const resetError = React.useCallback(() => {
    setError(null)
  }, [])

  const captureError = React.useCallback((error: Error) => {
    setError(error)
  }, [])

  React.useEffect(() => {
    if (error) {
      throw error
    }
  }, [error])

  return { captureError, resetError }
}
