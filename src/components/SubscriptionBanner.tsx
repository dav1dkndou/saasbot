'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Crown, AlertTriangle, Zap, CreditCard } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useSubscription } from '@/hooks/useSubscription'

type BannerWarning = {
  id: string
  type: 'warning' | 'info'
  icon: LucideIcon
  title: string
  message: string
  action: string
  actionType: 'upgrade' | 'payment'
  color: string
}

const dispatchUpgradeModal = () => {
  const upgradeEvent = new CustomEvent('openUpgradeModal', {
    detail: { targetPlan: 'pro' }
  })
  window.dispatchEvent(upgradeEvent)
}

interface SubscriptionBannerProps {
  className?: string
}

export function SubscriptionBanner({ className = '' }: SubscriptionBannerProps) {
  const {
    status,
    isTrialEndingSoon,
        planName,
    daysUntilTrialEnd,
    transactionUsage,
    botUsage
  } = useSubscription()
  
  const [dismissed, setDismissed] = useState<string[]>([])
  const upgrading = false

  if (!status?.hasSubscription) return null

  const warnings: BannerWarning[] = []

  if (isTrialEndingSoon() && !dismissed.includes('trial-ending')) {
    warnings.push({
      id: 'trial-ending',
      type: 'warning',
      icon: AlertTriangle,
      title: `Trial berakhir dalam ${daysUntilTrialEnd} hari!`,
      message: 'Upgrade sekarang untuk melanjutkan menggunakan semua fitur.',
      action: 'Upgrade Sekarang',
      actionType: 'upgrade',
      color: 'from-orange-500 to-red-500'
    })
  }

  if (transactionUsage.percentage >= 80 && !dismissed.includes('transaction-limit')) {
    warnings.push({
      id: 'transaction-limit',
      type: 'warning',
      icon: AlertTriangle,
      title: 'Mendekati batas transaksi!',
      message: `${transactionUsage.current}/${transactionUsage.limit} transaksi digunakan (${Math.round(transactionUsage.percentage)}%)`,
      action: 'Upgrade ke Pro',
      actionType: 'upgrade',
      color: 'from-yellow-500 to-orange-500'
    })
  }

  if (botUsage.percentage >= 80 && !dismissed.includes('bot-limit')) {
    warnings.push({
      id: 'bot-limit',
      type: 'warning',
      icon: AlertTriangle,
      title: 'Mendekati batas bot!',
      message: `${botUsage.current}/${botUsage.limit} bot dibuat`,
      action: 'Upgrade ke Pro',
      actionType: 'upgrade',
      color: 'from-blue-500 to-blue-500'
    })
  }

  if (planName === 'Basic Plan' && !dismissed.includes('pro-promotion')) {
    warnings.push({
      id: 'pro-promotion',
      type: 'info',
      icon: Crown,
      title: 'Unlock fitur Pro! ',
      message: 'Dapatkan unlimited transaksi, 3 bot, Digiflazz H2H, dan priority support.',
      action: 'Upgrade ke Pro',
      actionType: 'upgrade',
      color: 'from-purple-500 to-pink-500'
    })
  }

  const handleAction = (warning: { actionType: 'upgrade' | 'payment' }) => {
    if (warning.actionType === 'upgrade') {
      dispatchUpgradeModal()
    }
  }

  const handleDismiss = (warningId: string) => {
    setDismissed(prev => [...prev, warningId])
  }

  if (warnings.length === 0) return null

  return (
    <div className={`space-y-3 ${className}`}>
      <AnimatePresence>
        {warnings.map((warning) => (
          <motion.div
            key={warning.id}
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{ duration: 0.3 }}
            className={`relative overflow-hidden rounded-2xl bg-gradient-to-r ${warning.color} p-1`}
          >
            <div className="bg-slate-900/90 backdrop-blur-sm rounded-xl p-4">
              <div className="flex items-start gap-4">
                <div className="flex-shrink-0">
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-r ${warning.color} flex items-center justify-center`}>
                    <warning.icon className="w-5 h-5 text-white" />
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="text-white font-semibold text-sm mb-1">
                    {warning.title}
                  </h3>
                  <p className="text-white/80 text-sm mb-3">
                    {warning.message}
                  </p>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleAction(warning)}
                    disabled={upgrading}
                    className={`inline-flex items-center gap-2 bg-gradient-to-r ${warning.color} text-white px-4 py-2 rounded-lg text-sm font-medium hover:shadow-lg transition-all duration-200 disabled:opacity-50`}
                  >
                    {upgrading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        {warning.actionType === 'upgrade' && <Zap className="w-4 h-4" />}
                        {warning.actionType === 'payment' && <CreditCard className="w-4 h-4" />}
                        {warning.action}
                      </>
                    )}
                  </motion.button>
                </div>

                <button
                  onClick={() => handleDismiss(warning.id)}
                  className="flex-shrink-0 text-white/60 hover:text-white/80 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function UsageStats({ onUpgradeClick }: { onUpgradeClick?: (plan: 'pro') => void }) {
  const { status, transactionUsage, botUsage, planSlug } = useSubscription()

  if (!status?.hasSubscription) return null

  return (
    <div>
      {planSlug === 'basic' && (transactionUsage.percentage > 60 || botUsage.percentage > 60) && onUpgradeClick && (
        <div className="mt-4 p-3 bg-gradient-to-r from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-xl">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-white font-medium text-sm">Mendekati limit?</p>
              <p className="text-white/60 text-xs">Upgrade ke Pro untuk unlimited akses</p>
            </div>
            <button
              type="button"
              onClick={() => onUpgradeClick('pro')}
              className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:shadow-lg transition-all flex items-center gap-1"
            >
              <Crown className="w-3 h-3" />
              Upgrade
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
