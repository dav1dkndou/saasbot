'use client'

import { useCallback, useMemo } from 'react'
import { useTransactionLimits } from '@/hooks/useTransactionLimits'
import { useRouter } from 'next/navigation'
import { AlertTriangle, TrendingUp, Zap, ArrowUp } from 'lucide-react'

interface TransactionLimitsCardProps {
  className?: string
  showUpgradeButton?: boolean
}

type LimitState = 'danger' | 'warning' | 'safe'

const STATE_STYLES: Record<
  LimitState,
  {
    badge: string
    iconBox: string
    iconText: string
    progress: string
    label: string
  }
> = {
  danger: {
    badge: 'bg-red-500/20 border-red-500/30 text-red-400',
    iconBox: 'bg-red-500/20 border-red-500/30',
    iconText: 'text-red-400',
    progress: 'bg-red-500',
    label: 'Limit Reached'
  },
  warning: {
    badge: 'bg-yellow-500/20 border-yellow-500/30 text-yellow-400',
    iconBox: 'bg-yellow-500/20 border-yellow-500/30',
    iconText: 'text-yellow-400',
    progress: 'bg-yellow-500',
    label: 'Near Limit'
  },
  safe: {
    badge: 'bg-green-500/20 border-green-500/30 text-green-400',
    iconBox: 'bg-green-500/20 border-green-500/30',
    iconText: 'text-green-400',
    progress: 'bg-green-500',
    label: 'Active'
  }
}

export function TransactionLimitsCard({ className, showUpgradeButton = true }: TransactionLimitsCardProps) {
  const router = useRouter()

  const {
    data,
    loading,
    error,
    refresh,
    transactionsThisMonth,
    transactionLimit,
    usagePercentage,
    isNearLimit,
    isAtLimit,
    planName,
    isBasicPlan,
    isUnlimited,
    remainingTransactions
  } = useTransactionLimits()

  const limitState: LimitState = useMemo(
    () => (isAtLimit ? 'danger' : isNearLimit ? 'warning' : 'safe'),
    [isAtLimit, isNearLimit]
  )
  const styles = STATE_STYLES[limitState]
  const usageWidth = useMemo(() => `${Math.min(Math.max(usagePercentage, 0), 100)}%`, [usagePercentage])
  const remainingLabel = useMemo(
    () => (typeof remainingTransactions === 'number' ? `${remainingTransactions.toLocaleString()} remaining` : 'Unlimited'),
    [remainingTransactions]
  )

  const handleUpgrade = useCallback(() => {
    router.push('/dashboard/subscription')
  }, [router])

  const renderProgress = useCallback((wrapperClassName: string) => (
    <div className={wrapperClassName}>
      <div className="w-full bg-slate-600 rounded-full h-1.5">
        <div className={`h-1.5 rounded-full transition-all duration-300 ${styles.progress}`} style={{ width: usageWidth }} />
      </div>
      <div className="flex items-center justify-between text-[10px] text-white/60 mt-0.5">
        <span>{usagePercentage.toFixed(1)}% used</span>
        <span>{remainingLabel}</span>
      </div>
    </div>
  ), [remainingLabel, styles.progress, usagePercentage, usageWidth])

  if (loading) {
    return (
      <div className={`rounded-xl p-3 sm:p-4 ${className}`}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="p-1.5 sm:p-2 bg-blue-500/20 border border-blue-500/30 rounded-lg">
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Transaction Limits</h3>
              <p className="text-white/60 text-xs hidden sm:block">Loading...</p>
            </div>
          </div>
          <div className="flex-1 animate-pulse flex items-center gap-4">
            <div className="h-5 bg-slate-600 rounded w-24"></div>
            <div className="h-1.5 bg-slate-600 rounded flex-1 hidden sm:block"></div>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className={`rounded-xl p-3 sm:p-4 ${className}`}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="p-1.5 sm:p-2 bg-red-500/20 border border-red-500/30 rounded-lg">
              <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-red-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Transaction Limits</h3>
              <p className="text-red-300 text-xs line-clamp-1">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs rounded transition-colors flex-shrink-0"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={`rounded-xl p-3 sm:p-4 overflow-hidden ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          <div className={`p-1.5 sm:p-2 rounded-lg flex-shrink-0 ${styles.iconBox}`}>
            <TrendingUp className={`w-4 h-4 sm:w-5 sm:h-5 ${styles.iconText}`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-white font-semibold text-xs sm:text-sm">Transaction Limits</h3>
              <div className={`px-1.5 py-0.5 rounded border text-[10px] font-medium flex-shrink-0 ${styles.badge}`}>
                {styles.label}
              </div>
            </div>
            <p className="text-white/60 text-xs hidden sm:block">Batas transaksi bulanan</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-white/60 text-xs">Plan</span>
          <div className={`px-1.5 py-0.5 rounded border text-[10px] sm:text-xs font-medium flex items-center gap-1 ${
            isBasicPlan ? 'bg-blue-500/20 border-blue-500/30 text-blue-400' : 'bg-purple-500/20 border-purple-500/30 text-purple-400'
          }`}>
            {isBasicPlan ? <Zap className="h-2.5 w-2.5" /> : <TrendingUp className="h-2.5 w-2.5" />}
            <span>{planName}</span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex-shrink-0">
              <span className="text-lg sm:text-xl font-bold text-white">
                {transactionsThisMonth.toLocaleString()} / {isUnlimited ? '∞' : transactionLimit.toLocaleString()}
              </span>
            </div>
            {!isUnlimited && renderProgress('flex-1 min-w-0 hidden sm:block')}
          </div>
          {!isUnlimited && renderProgress('sm:hidden mt-1.5')}
        </div>

        {isAtLimit && (
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
            <span className="text-red-300 text-xs">Limit reached</span>
          </div>
        )}
        {isNearLimit && !isAtLimit && (
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <AlertTriangle className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0" />
            <span className="text-yellow-300 text-xs">Near limit</span>
          </div>
        )}

        {showUpgradeButton && isBasicPlan && (isAtLimit || isNearLimit) && (
          <button
            type="button"
            onClick={handleUpgrade}
            className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-3 py-1.5 rounded-lg font-medium transition-all duration-300 flex items-center gap-1.5 text-xs flex-shrink-0"
          >
            <ArrowUp className="h-3 w-3" />
            <span>Upgrade</span>
          </button>
        )}
      </div>

      {data?.message && (
        <p className="text-[10px] sm:text-xs text-white/60 bg-slate-700/50 rounded-lg p-1.5 sm:p-2 leading-relaxed mt-2">
          {data.message}
        </p>
      )}
    </div>
  )
}
