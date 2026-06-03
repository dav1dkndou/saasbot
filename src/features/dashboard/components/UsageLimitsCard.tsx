'use client'

import { Bot, Store, Package, AlertTriangle, Crown, TrendingUp } from 'lucide-react'
import { useSubscriptionLimits } from '@/contexts/auth'
import type { ComponentType } from 'react'

interface UsageLimitsCardProps {
  className?: string
  onUpgradeClick?: () => void
}

type UsageWarningFlags = {
  bots_near_limit: boolean
  stores_near_limit: boolean
  products_near_limit: boolean
  orders_near_limit: boolean
}

type ProgressTone = 'high' | 'medium' | 'safe'

type UsageItemConfig = {
  key: 'bots' | 'stores' | 'products' | 'orders'
  label: string
  icon: ComponentType<{ className?: string }>
  iconColorClassName: string
  currentValue: number
  maxValue: number
  percentage: number
  nearLimit: boolean
}

const DEFAULT_WARNING_FLAGS: UsageWarningFlags = {
  bots_near_limit: false,
  stores_near_limit: false,
  products_near_limit: false,
  orders_near_limit: false,
}

const PROGRESS_COLOR_CLASS: Record<ProgressTone, string> = {
  high: 'bg-red-500',
  medium: 'bg-yellow-500',
  safe: 'bg-green-500',
}

const PROGRESS_BG_COLOR_CLASS: Record<ProgressTone, string> = {
  high: 'bg-red-500/20',
  medium: 'bg-yellow-500/20',
  safe: 'bg-green-500/20',
}

const formatMaxValue = (value: number) => (value === -1 ? '∞' : value.toLocaleString('id-ID'))

const normalizePlanSlug = (value: string | null | undefined) => (value || '').replace(/_monthly|_yearly/g, '')

const getProgressTone = (percentage: number, isNearLimit: boolean): ProgressTone => {
  if (isNearLimit || percentage >= 80) {
    return 'high'
  }

  if (percentage >= 60) {
    return 'medium'
  }

  return 'safe'
}

const getProgressBarWidth = (percentage: number) => `${Math.min(percentage, 100)}%`

const hasAnyWarning = (warnings: UsageWarningFlags) => (
  warnings.bots_near_limit
  || warnings.stores_near_limit
  || warnings.products_near_limit
  || warnings.orders_near_limit
)

const getErrorMessage = (error: unknown): string => {
  if (typeof error === 'string' && error.trim()) {
    return error
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message
  }

  if (error && typeof error === 'object') {
    const candidate = (error as { message?: unknown }).message
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate
    }
  }

  return 'Terjadi kesalahan saat memuat data limit usage.'
}

const dispatchDefaultUpgradeEvent = () => {
  const upgradeEvent = new CustomEvent('openUpgradeModal')
  window.dispatchEvent(upgradeEvent)
}

export function UsageLimitsCard({ className = '', onUpgradeClick }: UsageLimitsCardProps) {
  const { limits, isLoading, error } = useSubscriptionLimits()

  if (isLoading) {
    return (
      <div className={`bg-slate-800 rounded-lg p-6 ${className}`}>
        <div className="animate-pulse">
          <div className="h-6 bg-slate-700 rounded w-1/3 mb-4"></div>
          <div className="space-y-3">
            <div className="h-4 bg-slate-700 rounded"></div>
            <div className="h-4 bg-slate-700 rounded w-5/6"></div>
            <div className="h-4 bg-slate-700 rounded w-4/6"></div>
          </div>
        </div>
      </div>
    )
  }

  if (error || !limits) {
    const errorMessage = getErrorMessage(error)

    return (
      <div className={`bg-slate-800 rounded-lg p-6 ${className}`}>
        <div className="text-center">
          <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-2" />
          <p className="text-red-400 font-medium">Error</p>
          <p className="text-gray-400 text-sm">{errorMessage}</p>
        </div>
      </div>
    )
  }

  const safeLimits = {
    subscription: {
      plan_name: limits.subscription?.plan_name || 'Free',
      plan_slug: limits.subscription?.plan_slug || 'free',
      is_trial: Boolean(limits.subscription?.is_trial),
    },
    limits: {
      max_bots: Number(limits.limits?.max_bots ?? 0),
      max_stores: Number(limits.limits?.max_stores ?? 0),
      max_products_per_store: Number(limits.limits?.max_products_per_store ?? 0),
      max_orders_per_month: Number(limits.limits?.max_orders_per_month ?? 0),
    },
    usage: {
      bots: Number(limits.usage?.bots ?? 0),
      stores: Number(limits.usage?.stores ?? 0),
      products: Number(limits.usage?.products ?? 0),
      orders_this_month: Number((limits.usage as { orders_this_month?: unknown; transactions_this_month?: unknown } | undefined)?.orders_this_month
        ?? (limits.usage as { transactions_this_month?: unknown } | undefined)?.transactions_this_month
        ?? 0),
    },
    usage_percentages: {
      bots: Number(limits.usage_percentages?.bots ?? 0),
      stores: Number(limits.usage_percentages?.stores ?? 0),
      products: Number(limits.usage_percentages?.products ?? 0),
      orders: Number(limits.usage_percentages?.orders ?? 0),
    },
    warnings: limits.warnings || DEFAULT_WARNING_FLAGS,
  }

  const warnings = safeLimits.warnings
  const normalizedPlanSlug = normalizePlanSlug(safeLimits.subscription.plan_slug)
  const isProPlan = normalizedPlanSlug === 'pro'

  const usageItems: UsageItemConfig[] = [
    {
      key: 'bots',
      label: 'Bots',
      icon: Bot,
      iconColorClassName: 'text-blue-400',
      currentValue: safeLimits.usage.bots,
      maxValue: safeLimits.limits.max_bots,
      percentage: safeLimits.usage_percentages.bots,
      nearLimit: warnings.bots_near_limit,
    },
    {
      key: 'stores',
      label: 'Stores',
      icon: Store,
      iconColorClassName: 'text-green-400',
      currentValue: safeLimits.usage.stores,
      maxValue: safeLimits.limits.max_stores,
      percentage: safeLimits.usage_percentages.stores,
      nearLimit: warnings.stores_near_limit,
    },
    {
      key: 'products',
      label: 'Products',
      icon: Package,
      iconColorClassName: 'text-purple-400',
      currentValue: safeLimits.usage.products,
      maxValue: safeLimits.limits.max_products_per_store,
      percentage: safeLimits.usage_percentages.products,
      nearLimit: warnings.products_near_limit,
    },
    {
      key: 'orders',
      label: 'Orders (Bulan Ini)',
      icon: TrendingUp,
      iconColorClassName: 'text-orange-400',
      currentValue: safeLimits.usage.orders_this_month,
      maxValue: safeLimits.limits.max_orders_per_month,
      percentage: safeLimits.usage_percentages.orders,
      nearLimit: warnings.orders_near_limit,
    },
  ]

  const handleUpgrade = () => {
    if (onUpgradeClick) {
      onUpgradeClick()
      return
    }

    dispatchDefaultUpgradeEvent()
  }

  return (
    <div className={`bg-slate-800 rounded-lg p-4 sm:p-6 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 sm:mb-6 gap-3 sm:gap-0">
        <div className="flex items-center gap-2 sm:gap-3">
          <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" />
          <h3 className="text-base sm:text-lg font-semibold text-white">Usage & Limits</h3>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Crown className={`w-4 h-4 sm:w-5 sm:h-5 ${isProPlan ? 'text-purple-400' : 'text-blue-400'}`} />
          <span className={`px-2 py-1 rounded text-xs font-medium ${isProPlan
            ? 'bg-purple-500/20 text-purple-400'
            : 'bg-blue-500/20 text-blue-400'
            }`}>
            {safeLimits.subscription.plan_name}
          </span>
          {safeLimits.subscription.is_trial && (
            <span className="bg-green-500/20 text-green-400 px-2 py-1 rounded text-xs">
              Trial
            </span>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {usageItems.map((item) => {
          const tone = getProgressTone(item.percentage, item.nearLimit)
          const Icon = item.icon

          return (
            <div key={item.key} className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${item.iconColorClassName}`} />
                  <span className="text-white text-sm font-medium">{item.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-white text-sm">
                    {item.currentValue.toLocaleString('id-ID')} / {formatMaxValue(item.maxValue)}
                  </span>
                  {item.nearLimit && (
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                  )}
                </div>
              </div>
              <div className={`w-full h-2 rounded-full ${PROGRESS_BG_COLOR_CLASS[tone]}`}>
                <div
                  className={`h-full rounded-full transition-all duration-300 ${PROGRESS_COLOR_CLASS[tone]}`}
                  style={{ width: getProgressBarWidth(item.percentage) }}
                />
              </div>
            </div>
          )
        })}
      </div>

      {hasAnyWarning(warnings) && (
        <div className="mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            <span className="text-red-400 font-medium text-sm">Mendekati Batas</span>
          </div>
          <p className="text-red-300 text-xs">
            Beberapa usage Anda mendekati batas. Pertimbangkan untuk upgrade ke plan yang lebih tinggi.
          </p>
        </div>
      )}

      {safeLimits.subscription.plan_slug === 'basic' && (
        <div className="mt-4">
          <button
            type="button"
            onClick={handleUpgrade}
            className="w-full bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white py-2 px-4 rounded-lg font-medium text-sm transition-all duration-200 flex items-center justify-center gap-2"
          >
            <Crown className="w-4 h-4" />
            Upgrade ke Pro
          </button>
        </div>
      )}
    </div>
  )
}
