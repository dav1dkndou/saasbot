'use client'

import { MouseEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, X, Crown, Clock, Zap, Lock } from 'lucide-react'
import { useAuth } from '@/contexts/auth'
import { useSubscriptionStatus } from '@/features/subscription'

interface TrialExpiredModalProps {
  isOpen?: boolean
  onClose?: () => void
  onUpgrade?: () => void
  forceOpen?: boolean
}

export function TrialExpiredModal({
  isOpen,
  onClose,
  onUpgrade,
  forceOpen = false
}: TrialExpiredModalProps) {
  const [mounted, setMounted] = useState(false)
  const { user } = useAuth()
  const shouldRenderByProps = Boolean(isOpen || forceOpen)
  const queryUserId = shouldRenderByProps ? user?.id : undefined

  const {
    data: subscriptionData,
    isLoading,
    error
  } = useSubscriptionStatus(queryUserId)

  const trial = subscriptionData?.subscription?.trial

  const trialStatus = useMemo(() => {
    if (!trial) return null

    return {
      isOnTrial: trial.isActive || false,
      isTrialExpired: trial.isActive && trial.daysRemaining <= 0,
      trialEndDate: trial.endsAt ? new Date(trial.endsAt) : null
    }
  }, [trial])

  const shouldRenderByTrial = Boolean(forceOpen || trialStatus?.isTrialExpired)

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleUpgrade = useCallback(() => {
    if (onUpgrade) {
      onUpgrade()
      return
    } else {
      window.dispatchEvent(new CustomEvent('openUpgradeModal', {
        detail: { targetPlan: 'pro' }
      }))
    }
  }, [onUpgrade])

  const handleClose = useCallback(() => {
    onClose?.()
  }, [onClose])

  const handleBackdropClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      handleClose()
    }
  }, [handleClose])

  if (!mounted) return null
  if (!shouldRenderByProps) return null

  if (isLoading) {
    return createPortal(
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[999999] p-4">
        <div className="bg-slate-800/95 backdrop-blur-md border border-slate-600/50 rounded-2xl p-8 max-w-md w-full">
          <div className="text-center">
            <Clock className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-4" />
            <p className="text-white">Memeriksa status subscription...</p>
          </div>
        </div>
      </div>,
      document.body
    )
  }

  if (error) {
    console.error('[TrialExpiredModal] Error loading subscription:', error)
  }

  if (!shouldRenderByTrial) return null

  return createPortal(
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[999999] p-4"
      onClick={handleBackdropClick}
    >
      <div className="bg-gradient-to-br from-slate-800/95 to-slate-900/95 backdrop-blur-md border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="relative">
          <div className="absolute inset-0 bg-gradient-to-r from-red-500 via-orange-500 to-red-500 opacity-20 animate-pulse" />
          <div className="relative bg-slate-800/50 p-6 border-b border-red-500/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-red-500/20 rounded-xl">
                  <AlertTriangle className="w-6 h-6 text-red-400" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white">Trial Berakhir</h2>
                  <p className="text-red-300 text-sm">Akses terbatas</p>
                </div>
              </div>
              {onClose && (
                <button
                  onClick={handleClose}
                  className="p-2 text-white/60 hover:text-white hover:bg-slate-700/50 rounded-xl transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto">
              <Lock className="w-8 h-8 text-red-400" />
            </div>
            <h3 className="text-lg font-semibold text-white">
              Trial Berakhir - Sekarang di Free Plan
            </h3>
            <p className="text-slate-300 text-sm leading-relaxed">
              Trial Anda telah berakhir dan akun otomatis downgrade ke Free Plan. 
              Upgrade kapan saja untuk kembali mengaktifkan bot dan akses fitur premium.
            </p>
          </div>

          <div className="bg-slate-700/30 rounded-xl p-4 space-y-3">
            <h4 className="text-white font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-orange-400" />
              Status Free Plan:
            </h4>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 bg-red-400 rounded-full" />
                Semua bot dinonaktifkan
              </li>
              <li className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 bg-red-400 rounded-full" />
                Tidak dapat membuat produk/toko baru
              </li>
              <li className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 bg-green-400 rounded-full" />
                Akses dashboard (baca-saja)
              </li>
              <li className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 bg-green-400 rounded-full" />
                Tetap dapat withdraw saldo
              </li>
              <li className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 bg-green-400 rounded-full" />
                Data & konfigurasi tersimpan aman
              </li>
            </ul>
          </div>

          {trialStatus?.trialEndDate && (
            <div className="text-center text-sm text-slate-400">
              Trial berakhir pada{' '}
              <span className="text-white font-medium">
                {trialStatus.trialEndDate.toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric'
                })}
              </span>
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={handleUpgrade}
              className="w-full bg-gradient-to-r from-red-500 to-orange-500 hover:from-red-600 hover:to-orange-600 text-white py-3 px-6 rounded-xl font-semibold flex items-center justify-center gap-2 transition-all hover:shadow-lg hover:shadow-red-500/25"
            >
              <Crown className="w-5 h-5" />
              Upgrade Sekarang
            </button>

            <button
              onClick={handleUpgrade}
              className="w-full bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white py-3 px-6 rounded-xl font-medium flex items-center justify-center gap-2 transition-all hover:shadow-lg hover:shadow-blue-500/25"
            >
              <Zap className="w-5 h-5" />
              Lihat Plan & Harga
            </button>

            {onClose && (
              <button
                onClick={handleClose}
                className="w-full bg-slate-600/50 hover:bg-slate-600/70 text-slate-300 hover:text-white py-2 px-6 rounded-xl font-medium transition-all"
              >
                Tutup untuk Sementara
              </button>
            )}
          </div>

          <div className="text-center text-xs text-slate-500">
            Upgrade ke Basic atau Pro untuk mengaktifkan bot dan akses fitur premium.
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
