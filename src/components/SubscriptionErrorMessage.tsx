'use client'

import { AlertTriangle, Crown, ExternalLink, Zap } from 'lucide-react'
import { useSubscription } from '@/hooks/useSubscription'

const dispatchUpgradeModal = () => {
  const upgradeEvent = new CustomEvent('openUpgradeModal', {
    detail: { targetPlan: 'pro' }
  })
  window.dispatchEvent(upgradeEvent)
}

const ERROR_STYLE_MAP = {
  limit_reached: {
    bgColor: 'bg-red-500/10 border-red-500/30',
    buttonColor: 'bg-red-500 hover:bg-red-600'
  },
  trial_expired: {
    bgColor: 'bg-orange-500/10 border-orange-500/30',
    buttonColor: 'bg-orange-500 hover:bg-orange-600'
  },
  subscription_expired: {
    bgColor: 'bg-red-500/10 border-red-500/30',
    buttonColor: 'bg-red-500 hover:bg-red-600'
  },
  feature_locked: {
    bgColor: 'bg-blue-500/10 border-blue-500/30',
    buttonColor: 'bg-blue-500 hover:bg-blue-600'
  },
  default: {
    bgColor: 'bg-gray-500/10 border-gray-500/30',
    buttonColor: 'bg-gray-500 hover:bg-gray-600'
  }
} as const

interface SubscriptionErrorMessageProps {
  type: 'limit_reached' | 'trial_expired' | 'subscription_expired' | 'feature_locked'
  feature: string
  limit?: number
  current?: number
  className?: string
  onUpgrade?: () => void
}

export function SubscriptionErrorMessage({
  type,
  feature,
  limit,
  current,
  className = '',
  onUpgrade
}: SubscriptionErrorMessageProps) {
  const { planName } = useSubscription()

  const handleUpgrade = () => {
    if (onUpgrade) {
      onUpgrade()
      return
    }

    dispatchUpgradeModal()
  }

  const getErrorConfig = () => {
    switch (type) {
      case 'limit_reached':
        return {
          icon: <AlertTriangle className="w-5 h-5 text-red-400" />,
          title: `Limit ${feature} Tercapai!`,
          message: `Anda telah mencapai batas maksimal ${limit} ${feature} untuk plan ${planName}. Upgrade ke Pro untuk mendapatkan akses unlimited.`,
          ...ERROR_STYLE_MAP.limit_reached
        }

      case 'trial_expired':
        return {
          icon: <Crown className="w-5 h-5 text-orange-400" />,
          title: 'Trial Telah Berakhir',
          message: `Trial period Anda telah berakhir. Upgrade ke plan berbayar untuk melanjutkan menggunakan ${feature}.`,
          ...ERROR_STYLE_MAP.trial_expired
        }

      case 'subscription_expired':
        return {
          icon: <AlertTriangle className="w-5 h-5 text-red-400" />,
          title: 'Subscription Telah Berakhir',
          message: `Subscription Anda telah berakhir. Perpanjang subscription untuk melanjutkan menggunakan ${feature}.`,
          ...ERROR_STYLE_MAP.subscription_expired
        }

      case 'feature_locked':
        return {
          icon: <Zap className="w-5 h-5 text-blue-400" />,
          title: 'Fitur Premium',
          message: `${feature} adalah fitur premium yang hanya tersedia untuk plan Pro. Upgrade sekarang untuk mengakses fitur ini.`,
          ...ERROR_STYLE_MAP.feature_locked
        }

      default:
        return {
          icon: <AlertTriangle className="w-5 h-5 text-gray-400" />,
          title: 'Akses Terbatas',
          message: `Akses ke ${feature} terbatas pada plan Anda saat ini.`,
          ...ERROR_STYLE_MAP.default
        }
    }
  }

  const config = getErrorConfig()

  return (
    <div className={`border rounded-2xl p-4 ${config.bgColor} ${className}`}>
      <div className="flex items-start gap-3">
        {config.icon}
        <div className="flex-1">
          <h3 className="text-white font-semibold mb-1">{config.title}</h3>
          <p className="text-white/80 text-sm mb-3">{config.message}</p>

          {current !== undefined && limit !== undefined && (
            <div className="text-xs text-white/60 mb-3">
              Current usage: {current}/{limit} {feature}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleUpgrade}
              className={`${config.buttonColor} text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2`}
            >
              <Crown className="w-4 h-4" />
              Upgrade ke Pro
            </button>

            <button
              type="button"
              onClick={() => window.open('/pricing', '_blank')}
              className="bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              Lihat Pricing
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function InlineSubscriptionError({
  type,
  feature,
  limit,
  current,
  className = ''
}: SubscriptionErrorMessageProps) {
  const { planName } = useSubscription()

  const getMessage = () => {
    switch (type) {
      case 'limit_reached':
        return `Limit ${feature} tercapai (${current}/${limit}). Upgrade ke Pro untuk unlimited ${feature}.`
      case 'trial_expired':
        return `Trial berakhir. Upgrade untuk melanjutkan menggunakan ${feature}.`
      case 'subscription_expired':
        return `Subscription berakhir. Perpanjang untuk melanjutkan menggunakan ${feature}.`
      case 'feature_locked':
        return `${feature} adalah fitur premium. Upgrade ke Pro untuk mengakses.`
      default:
        return `Akses ${feature} terbatas pada plan ${planName}.`
    }
  }

  const handleUpgrade = () => {
    window.open('/pricing', '_blank')
  }

  return (
    <div className={`bg-red-500/10 border border-red-500/30 rounded-lg p-3 ${className}`}>
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
        <p className="text-red-300 text-sm flex-1">{getMessage()}</p>
        <button
          type="button"
          onClick={handleUpgrade}
          className="bg-red-500 hover:bg-red-600 text-white px-3 py-1 rounded text-xs font-medium transition-colors"
        >
          Upgrade
        </button>
      </div>
    </div>
  )
}

interface UsageProgressProps {
  current: number
  limit: number
  label: string
  className?: string
}

export function UsageProgress({ current, limit, label, className = '' }: UsageProgressProps) {
  const percentage = limit === -1 ? 0 : (current / limit) * 100
  const isUnlimited = limit === -1
  const isApproachingLimit = percentage >= 80
  const isAtLimit = percentage >= 100

  const getColorClasses = () => {
    if (isUnlimited) return 'text-yellow-400 bg-yellow-400'
    if (isAtLimit) return 'text-red-400 bg-red-400'
    if (isApproachingLimit) return 'text-orange-400 bg-orange-400'
    return 'text-green-400 bg-green-400'
  }

  const colors = getColorClasses()

  return (
    <div className={`${className}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-white/80">{label}</span>
        <span className={`text-sm font-medium ${colors.split(' ')[0]}`}>
          {current}/{isUnlimited ? '∞' : limit}
        </span>
      </div>

      {!isUnlimited && (
        <div className="w-full bg-slate-600 rounded-full h-2">
          <div
            className={`h-2 rounded-full transition-all duration-300 ${colors.split(' ')[1]}`}
            style={{ width: `${Math.min(percentage, 100)}%` }}
          />
        </div>
      )}

      {!isUnlimited && (
        <div className={`text-xs mt-1 ${colors.split(' ')[0]}`}>
          {percentage.toFixed(0)}% digunakan
        </div>
      )}
    </div>
  )
}

interface PlanBadgeProps {
  planName: string
  isOnTrial?: boolean
  daysUntilTrialEnd?: number
  className?: string
}

export function PlanBadge({ planName, isOnTrial, daysUntilTrialEnd, className = '' }: PlanBadgeProps) {
  const getBadgeStyle = () => {
    if (planName === 'Pro') {
      return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30'
    }
    if (isOnTrial) {
      return 'bg-blue-500/20 text-blue-400 border-blue-500/30'
    }
    return 'bg-gray-500/20 text-gray-400 border-gray-500/30'
  }

  const getIcon = () => {
    if (planName === 'Pro') {
      return <Crown className="w-3 h-3" />
    }
    return <Zap className="w-3 h-3" />
  }

  return (
    <div className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-xs font-medium ${getBadgeStyle()} ${className}`}>
      {getIcon()}
      <span>{planName}</span>
      {isOnTrial && daysUntilTrialEnd !== undefined && (
        <span className="opacity-80">({daysUntilTrialEnd}d trial)</span>
      )}
    </div>
  )
}
