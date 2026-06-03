'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { X, CheckCircle, AlertTriangle, Info, XCircle } from 'lucide-react'
import { withAppBasePath } from '@/lib/url-utils'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

interface Toast {
  id: string
  type: ToastType
  title: string
  message?: string
  duration?: number
  action?: {
    label: string
    onClick: () => void
  }
}

interface NotificationToastProps {
  toast: Toast
  onClose: (id: string) => void
}

const toastIcons = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info
} as const

const toastColors = {
  success: 'bg-green-500/90 border-green-400/50 text-green-50',
  error: 'bg-red-500/90 border-red-400/50 text-red-50',
  warning: 'bg-yellow-500/90 border-yellow-400/50 text-yellow-50',
  info: 'bg-blue-500/90 border-blue-400/50 text-blue-50'
} as const

const DEFAULT_TOAST_DURATION_MS = 5000
const ERROR_TOAST_DURATION_MS = 8000
const EXIT_ANIMATION_MS = 300
const SESSION_WARNING_DURATION_MS = 120000
const FALLBACK_SUPPORT_EMAIL = 'support@runcubesapps.id'

const createToastId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  return `toast_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
}

function NotificationToast({ toast, onClose }: NotificationToastProps) {
  const [isVisible, setIsVisible] = useState(false)
  const [isExiting, setIsExiting] = useState(false)
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const Icon = toastIcons[toast.type]
  const colorClass = toastColors[toast.type]

  const handleClose = useCallback(() => {
    if (isExiting) {
      return
    }

    setIsExiting(true)
    exitTimerRef.current = setTimeout(() => {
      onClose(toast.id)
    }, EXIT_ANIMATION_MS)
  }, [onClose, toast.id, isExiting])

  useEffect(() => {
    setIsVisible(true)

    if (!toast.duration || toast.duration <= 0) {
      return
    }

    const timer = setTimeout(() => {
      handleClose()
    }, toast.duration)

    return () => clearTimeout(timer)
  }, [toast.duration, handleClose])

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current)
      }
    }
  }, [])

  return (
    <div
      className={`
        fixed top-4 right-4 z-50 max-w-sm w-full transform transition-all duration-300 ease-out
        ${isVisible && !isExiting
          ? 'translate-x-0 opacity-100 scale-100'
          : 'translate-x-full opacity-0 scale-95'
        }
      `}
    >
      <div className={`
        rounded-xl border backdrop-blur-sm shadow-2xl p-4 relative overflow-hidden
        ${colorClass}
      `}>
        <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />

        <div className="relative flex items-start gap-3">
          <div className="flex-shrink-0 mt-0.5">
            <Icon className="w-5 h-5" />
          </div>

          <div className="flex-1 min-w-0">
            <h4 className="font-semibold text-sm mb-1 truncate">
              {toast.title}
            </h4>
            {toast.message && (
              <p className="text-sm opacity-90 leading-relaxed">
                {toast.message}
              </p>
            )}

            {toast.action && (
              <button
                type="button"
                onClick={toast.action.onClick}
                className="mt-2 text-sm font-medium underline hover:no-underline transition-all"
              >
                {toast.action.label}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="flex-shrink-0 p-1 hover:bg-white/20 rounded-lg transition-colors"
            title="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {toast.duration && toast.duration > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
            <div
              className="h-full bg-white/40 transition-all ease-linear"
              style={{
                width: '100%',
                animation: `shrink ${toast.duration}ms linear forwards`
              }}
            />
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  )
}

class ToastManager {
  private listeners: ((toasts: Toast[]) => void)[] = []
  private toasts: Toast[] = []

  subscribe(listener: (toasts: Toast[]) => void) {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener)
    }
  }

  private notify() {
    this.listeners.forEach(listener => listener([...this.toasts]))
  }

  show(toast: Omit<Toast, 'id'>) {
    const id = createToastId()
    const newToast: Toast = {
      ...toast,
      id,
      duration: toast.duration ?? DEFAULT_TOAST_DURATION_MS
    }

    this.toasts.push(newToast)
    this.notify()

    return id
  }

  dismiss(id: string) {
    this.toasts = this.toasts.filter(toast => toast.id !== id)
    this.notify()
  }

  dismissAll() {
    this.toasts = []
    this.notify()
  }

  success(title: string, message?: string, options?: Partial<Toast>) {
    return this.show({ type: 'success', title, message, ...options })
  }

  error(title: string, message?: string, options?: Partial<Toast>) {
    return this.show({ type: 'error', title, message, duration: ERROR_TOAST_DURATION_MS, ...options })
  }

  warning(title: string, message?: string, options?: Partial<Toast>) {
    return this.show({ type: 'warning', title, message, ...options })
  }

  info(title: string, message?: string, options?: Partial<Toast>) {
    return this.show({ type: 'info', title, message, ...options })
  }

  sessionExpired(returnUrl?: string) {
    return this.error(
      'Sesi Berakhir',
      'Sesi Anda telah berakhir. Silakan login kembali untuk melanjutkan.',
      {
        duration: 0,
        action: {
          label: 'Login Kembali',
          onClick: () => {
            const loginUrl = new URL(withAppBasePath('/auth/login'), window.location.origin)
            if (returnUrl) {
              loginUrl.searchParams.set('returnUrl', returnUrl)
            }
            window.location.href = loginUrl.toString()
          }
        }
      }
    )
  }

  inactivityTimeout() {
    return this.warning(
      'Sesi Tidak Aktif',
      'Anda akan otomatis logout karena tidak ada aktivitas dalam 2 menit.',
      {
        duration: SESSION_WARNING_DURATION_MS,
        action: {
          label: 'Tetap Login',
          onClick: () => {
            document.dispatchEvent(new Event('mousedown'))
          }
        }
      }
    )
  }

  accountSuspended() {
    return this.error(
      'Akun Disuspend',
      'Akun Anda telah disuspend. Hubungi support untuk bantuan.',
      {
        duration: 0,
        action: {
          label: 'Hubungi Support',
          onClick: () => {
            window.open(`mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL || FALLBACK_SUPPORT_EMAIL}`, '_blank')
          }
        }
      }
    )
  }

  insufficientPermissions() {
    return this.error(
      'Akses Ditolak',
      'Anda tidak memiliki izin untuk mengakses halaman ini.',
      {
        action: {
          label: 'Ke Beranda',
          onClick: () => {
            window.location.href = '/'
          }
        }
      }
    )
  }
}

export const toast = new ToastManager()

export function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const handleClose = useCallback((id: string) => {
    toast.dismiss(id)
  }, [])

  useEffect(() => {
    return toast.subscribe(setToasts)
  }, [])

  return (
    <div className="fixed top-0 right-0 z-50 p-4 space-y-2 pointer-events-none">
      {toasts.map(toastItem => (
        <div key={toastItem.id} className="pointer-events-auto">
          <NotificationToast
            toast={toastItem}
            onClose={handleClose}
          />
        </div>
      ))}
    </div>
  )
}
