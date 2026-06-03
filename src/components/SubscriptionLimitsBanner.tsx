'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Crown, AlertTriangle, Zap, Package, Bot, Store } from 'lucide-react'
import { useSubscription } from '@/hooks/useSubscription'

const dispatchUpgradeModal = () => {
  const upgradeEvent = new CustomEvent('openUpgradeModal', {
    detail: { targetPlan: 'pro' }
  })
  window.dispatchEvent(upgradeEvent)
}

const ICON_MAP = {
  bots: <Bot className="w-5 h-5" />,
  products: <Package className="w-5 h-5" />,
  stores: <Store className="w-5 h-5" />,
  transactions: <Zap className="w-5 h-5" />
} as const

const CARD_ICON_MAP = {
  bots: <Bot className="w-5 h-5 sm:w-6 sm:h-6" />,
  products: <Package className="w-5 h-5 sm:w-6 sm:h-6" />,
  stores: <Store className="w-5 h-5 sm:w-6 sm:h-6" />,
  transactions: <Zap className="w-5 h-5 sm:w-6 sm:h-6" />
} as const

interface SubscriptionLimitsBannerProps {
  type: 'bots' | 'products' | 'stores' | 'transactions'
  currentUsage: number
  className?: string
}

export function SubscriptionLimitsBanner({ type, className = '' }: SubscriptionLimitsBannerProps) {
  const [dismissed, setDismissed] = useState(false)
  const {
    checkLimit,
    planName,
    isOnTrial,
    daysUntilTrialEnd
  } = useSubscription()

  const limits = checkLimit(type as 'bots' | 'transactions')
  const isApproachingLimit = limits.percentage >= 80
  const isAtLimit = !limits.allowed

  if (dismissed || (!isApproachingLimit && !isAtLimit)) {
    return null
  }

  const typeLabel = `${type.charAt(0).toUpperCase() + type.slice(1)}`

  const title = isAtLimit ? `Limit ${typeLabel} Tercapai!` : `Mendekati Limit ${typeLabel}`

  const limitText = limits.limit === -1 ? 'unlimited' : limits.limit
  const baseMessage = `Anda telah menggunakan ${limits.current} dari ${limitText} ${type} yang tersedia di plan ${planName}.`
  const message = isOnTrial
    ? `${baseMessage} Trial berakhir dalam ${daysUntilTrialEnd} hari.`
    : baseMessage

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        className={`${isAtLimit ? 'bg-red-500/10 border-red-500/30' : 'bg-orange-500/10 border-orange-500/30'} border rounded-2xl p-4 mb-6 ${className}`}
      >
        <div className="flex items-center gap-3">
          <div className={`${isAtLimit ? 'text-red-400' : 'text-orange-400'}`}>
            {ICON_MAP[type] || <AlertTriangle className="w-5 h-5" />}
          </div>
          <div className="flex-1">
            <h3 className={`${isAtLimit ? 'text-red-400' : 'text-orange-400'} font-semibold`}>
              {title}
            </h3>
            <p className={`${isAtLimit ? 'text-red-300/80' : 'text-orange-300/80'} text-sm`}>
              {message}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={dispatchUpgradeModal}
              className={`${isAtLimit ? 'bg-red-500 hover:bg-red-600' : 'bg-orange-500 hover:bg-orange-600'} text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors`}
            >
              Upgrade Sekarang
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              title="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}

interface UsageStatsCardProps {
  type: 'bots' | 'products' | 'stores' | 'transactions'
  current: number
  limit: number
  percentage: number
  planName: string
  className?: string
}

export function UsageStatsCard({
  type,
  current,
  limit,
  percentage,
  planName,
  className = ''
}: UsageStatsCardProps) {
  const isApproachingLimit = percentage >= 80
  const isUnlimited = limit === -1

  const title = `${type.charAt(0).toUpperCase() + type.slice(1)} Limits`

  const getColorClasses = () => {
    if (isUnlimited) {
      return {
        bg: 'bg-yellow-500/20 border border-yellow-500/30',
        icon: 'text-yellow-400',
        text: 'text-yellow-400',
        progress: 'bg-yellow-400'
      }
    }

    if (isApproachingLimit) {
      return {
        bg: 'bg-orange-500/20 border border-orange-500/30',
        icon: 'text-orange-400',
        text: 'text-orange-400',
        progress: 'bg-orange-400'
      }
    }

    return {
      bg: 'bg-green-500/20 border border-green-500/30',
      icon: 'text-green-400',
      text: 'text-green-400',
      progress: 'bg-green-400'
    }
  }

  const colors = getColorClasses()

  return (
    <div className={`bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-6 ${className}`}>
      <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-4">
        <div className={`p-2 sm:p-3 rounded-xl ${colors.bg}`}>
          {isUnlimited ? (
            <Crown className={`w-5 h-5 sm:w-6 sm:h-6 ${colors.icon}`} />
          ) : (
            <div className={colors.icon}>
              {CARD_ICON_MAP[type] || <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6" />}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-white font-semibold text-sm sm:text-base">{title}</h3>
          <p className="text-white/60 text-xs sm:text-sm">Plan {planName}</p>
        </div>
      </div>

      <div className="text-xl sm:text-2xl font-bold text-white">
        {current}/{isUnlimited ? '∞' : limit}
      </div>

      <div className={`text-xs sm:text-sm mt-2 ${colors.text}`}>
        {isUnlimited ? 'Unlimited' : `${percentage.toFixed(0)}% digunakan`}
      </div>

      {!isUnlimited && (
        <div className="w-full bg-slate-600 rounded-full h-2 mt-2">
          <div
            className={`h-2 rounded-full transition-all duration-300 ${colors.progress}`}
            style={{ width: `${Math.min(percentage, 100)}%` }}
          />
        </div>
      )}
    </div>
  )
}

export function TrialExpiryBanner() {
  const [dismissed, setDismissed] = useState(false)
  const { isOnTrial, daysUntilTrialEnd } = useSubscription()

  if (dismissed || !isOnTrial || daysUntilTrialEnd > 3) {
    return null
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-6"
      >
        <div className="flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-red-400" />
          <div className="flex-1">
            <h3 className="text-red-400 font-semibold">Trial Akan Berakhir!</h3>
            <p className="text-red-300/80 text-sm">
              Trial Anda akan berakhir dalam {daysUntilTrialEnd} hari.
              Semua fitur akan dibatasi setelah trial berakhir.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={dispatchUpgradeModal}
              className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              Upgrade Sekarang
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              title="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}
