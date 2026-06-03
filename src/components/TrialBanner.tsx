'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Clock, Crown, X, Zap } from 'lucide-react'
import { getTrialStatus, formatTrialMessage } from '@/lib/trial-utils'
import { useAuth } from '@/contexts/auth'
import { useStartTrialWithUserId } from '@/features/subscription'
import { TrialStatus } from '@/types/trial'
import { toast } from 'sonner'

const TRIAL_BANNER_DISMISS_KEY = 'trialBannerDismissed'

const dispatchUpgradeModal = () => {
  window.dispatchEvent(new CustomEvent('openUpgradeModal', {
    detail: { targetPlan: 'pro' }
  }))
}

interface TrialBannerProps {
  className?: string
  onUpgradeClick?: () => void
}

export function TrialBanner({ className = '', onUpgradeClick }: TrialBannerProps) {
  const { user, profile, isLoadingUser: authLoading } = useAuth()
  const [isVisible, setIsVisible] = useState(true)

  const { startTrialForPlan, isPending: isStartingTrial } = useStartTrialWithUserId(user?.id)

  const dismissStorageKey = useMemo(
    () => `${TRIAL_BANNER_DISMISS_KEY}_${user?.id || 'anonymous'}`,
    [user?.id]
  )

  useEffect(() => {
    if (typeof window === 'undefined') return

    const dismissed = localStorage.getItem(dismissStorageKey)
    if (dismissed) {
      setIsVisible(false)
      return
    }

    setIsVisible(true)
  }, [dismissStorageKey])

  const trialStatus = useMemo<TrialStatus | null>(() => {
    if (authLoading) return null
    if (!user?.id || !profile?.id) return null

    return getTrialStatus({
      is_trial: profile.subscription_plan === 'trial',
      trial_started_at: null,
      trial_ends_at: profile.subscription_expires_at ?? null,
      status: profile.subscription_status ?? undefined
    })
  }, [
    authLoading,
    profile?.id,
    profile?.subscription_expires_at,
    profile?.subscription_plan,
    profile?.subscription_status,
    user?.id
  ])

  const shouldRender = useMemo(() => {
    if (authLoading || !isVisible || !trialStatus) return false
    if (!trialStatus.isOnTrial && !trialStatus.isTrialExpired && !trialStatus.isEligibleForTrial) return false
    if (trialStatus.daysRemaining < 0 && !trialStatus.isTrialExpired) return false
    return true
  }, [authLoading, isVisible, trialStatus])

  const message = useMemo(() => {
    if (!trialStatus) return null
    return formatTrialMessage(trialStatus)
  }, [trialStatus])

  const bannerStyles = useMemo(() => {
    const baseStyles = 'relative p-4 sm:p-6 rounded-xl border flex items-start gap-4 transition-all duration-300'
    if (!message) return `${baseStyles} bg-blue-500/10 border-blue-500/30 text-blue-300`
    if (message.type === 'danger') return `${baseStyles} bg-red-500/10 border-red-500/30 text-red-300`
    if (message.type === 'warning') return `${baseStyles} bg-orange-500/10 border-orange-500/30 text-orange-300`
    return `${baseStyles} bg-blue-500/10 border-blue-500/30 text-blue-300`
  }, [message])

  const buttonStyles = useMemo(() => {
    if (!message) return 'bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white'
    if (message.type === 'danger') return 'bg-red-500 hover:bg-red-600 text-white'
    if (message.type === 'warning') return 'bg-orange-500 hover:bg-orange-600 text-white'
    return 'bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white'
  }, [message])

  const icon = useMemo(() => {
    if (!trialStatus || !message) return <Crown className="w-6 h-6 text-blue-400 flex-shrink-0 mt-0.5" />
    if (trialStatus.isTrialExpired) return <AlertTriangle className="w-6 h-6 text-red-400 flex-shrink-0 mt-0.5" />
    if (message.urgency === 'high') return <Clock className="w-6 h-6 text-orange-400 flex-shrink-0 mt-0.5" />
    return <Crown className="w-6 h-6 text-blue-400 flex-shrink-0 mt-0.5" />
  }, [message, trialStatus])

  const handleStartTrial = useCallback(async () => {
    if (!user?.id) {
      toast.error('Sesi tidak valid. Silakan login kembali.')
      return
    }

    try {
      await startTrialForPlan('basic')
    } catch (error) {
      console.error('Error starting trial:', error)
    }
  }, [startTrialForPlan, user?.id])

  const handleUpgrade = useCallback(() => {
    if (trialStatus?.isEligibleForTrial) {
      void handleStartTrial()
      return
    }

    if (onUpgradeClick) {
      onUpgradeClick()
    } else {
      dispatchUpgradeModal()
    }
  }, [handleStartTrial, onUpgradeClick, trialStatus?.isEligibleForTrial])

  const handleDismiss = useCallback(() => {
    setIsVisible(false)
    localStorage.setItem(dismissStorageKey, new Date().toISOString())
  }, [dismissStorageKey])

  if (!shouldRender || !trialStatus || !message) return null

  return (
    <div className={`${bannerStyles} ${className}`}>
      {icon}

      <div className="flex-1 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-white mb-1">{message.title}</h3>
            <p className="text-sm opacity-90">{message.message}</p>

            {trialStatus.isOnTrial && trialStatus.trialEndDate && trialStatus.daysRemaining > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs opacity-75">
                <div className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>Sisa: {trialStatus.daysRemaining} hari</span>
                </div>
                <div>
                  Berakhir: {trialStatus.trialEndDate.toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleUpgrade}
              disabled={isStartingTrial}
              className={`px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-all hover:shadow-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${buttonStyles}`}
            >
              {isStartingTrial ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Processing...</span>
                </>
              ) : trialStatus.isTrialExpired ? (
                <>
                  <Zap className="w-4 h-4" />
                  <span>Upgrade Sekarang</span>
                </>
              ) : trialStatus.isEligibleForTrial ? (
                <>
                  <Crown className="w-4 h-4" />
                  <span>Mulai Trial Gratis</span>
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4" />
                  <span>Upgrade</span>
                </>
              )}
            </button>

            {message.urgency !== 'high' && (
              <button
                onClick={handleDismiss}
                className="p-2 hover:bg-white/10 rounded-lg transition-colors"
                title="Tutup banner"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {message.urgency === 'high' && (
        <div className="absolute inset-0 rounded-xl border-2 border-transparent bg-gradient-to-r from-red-500 via-orange-500 to-red-500 opacity-50 animate-pulse pointer-events-none"
          style={{ padding: '1px' }}>
          <div className="w-full h-full rounded-xl bg-slate-800" />
        </div>
      )}
    </div>
  )
}
