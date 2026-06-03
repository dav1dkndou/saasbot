'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { BarChart3, CheckCircle, Settings, Shield, User, type LucideIcon } from 'lucide-react'
import { useSuperAdminCheck } from '../hooks/useSuperAdminCheck'
import { useDashboardChoice } from '../hooks/useDashboardChoice'
import { DashboardSelectionLoading } from './DashboardSelectionLoading'
import type { DashboardChoice } from '../types'

type DashboardFeature = {
  icon: LucideIcon
  label: string
}

type DashboardCard = {
  value: DashboardChoice
  title: string
  description: string
  icon: LucideIcon
  iconWrapperClassName: string
  features: DashboardFeature[]
}

const PAGE_WRAPPER_CLASS = 'min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4'
const CARD_CONTAINER_CLASS = 'bg-gradient-to-br from-slate-800/80 to-slate-700/60 backdrop-blur-sm border border-slate-600/50 rounded-2xl sm:rounded-3xl p-4 sm:p-8 h-full'
const ACTIVE_CARD_CLASS = 'ring-2 ring-blue-500 scale-105'
const INACTIVE_CARD_CLASS = 'hover:scale-105'
const CONTINUE_BUTTON_ENABLED_CLASS = 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg hover:shadow-xl'
const CONTINUE_BUTTON_DISABLED_CLASS = 'bg-slate-700 text-slate-400 cursor-not-allowed'

const DASHBOARD_CARDS: DashboardCard[] = [
  {
    value: 'user',
    title: 'Regular User Dashboard',
    description: 'Access your personal dashboard with bot management, products, orders, and analytics.',
    icon: User,
    iconWrapperClassName: 'p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-gradient-to-br from-green-500 to-emerald-600 shadow-lg',
    features: [
      { icon: BarChart3, label: 'Personal Analytics' },
      { icon: Settings, label: 'Bot Management' },
      { icon: User, label: 'Customer Interface' }
    ]
  },
  {
    value: 'admin',
    title: 'Super Admin Dashboard',
    description: 'Administrative control panel with user management, system analytics, and platform oversight.',
    icon: Shield,
    iconWrapperClassName: 'p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 shadow-lg',
    features: [
      { icon: Shield, label: 'User Management' },
      { icon: BarChart3, label: 'System Analytics' },
      { icon: Settings, label: 'Platform Control' }
    ]
  }
]

export function DashboardSelector() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { loading, isAuthorized } = useSuperAdminCheck()
  const {
    selectedDashboard,
    setSelectedDashboard,
    rememberChoice,
    setRememberChoice,
    clearPreference,
    handleSelection,
  } = useDashboardChoice()

  const onContinue = () => {
    if (!selectedDashboard) return

    const redirectTo = handleSelection(selectedDashboard, rememberChoice)
    const redirectFrom = searchParams?.get('redirectedFrom')
    router.replace(redirectFrom || redirectTo)
  }

  const continueLabel = `Continue to ${selectedDashboard === 'admin' ? 'Super Admin' : 'User'} Dashboard`

  if (loading) {
    return <DashboardSelectionLoading />
  }

  if (!isAuthorized) {
    return null
  }

  return (
    <div className={PAGE_WRAPPER_CLASS}>
      <div className="w-full max-w-4xl">
        <div className="text-center mb-6 sm:mb-8">
          <Shield className="h-10 w-10 sm:h-16 sm:w-16 text-blue-400 mx-auto mb-3 sm:mb-4" />
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2">Choose Your Dashboard</h1>
          <p className="text-white/70 text-sm sm:text-lg px-2">You have super admin privileges. Select which dashboard you would like to access.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
          {DASHBOARD_CARDS.map(card => {
            const CardIcon = card.icon
            const isSelected = selectedDashboard === card.value
            const selectionClassName = isSelected ? ACTIVE_CARD_CLASS : INACTIVE_CARD_CLASS

            return (
              <div
                key={card.value}
                className={`relative group cursor-pointer transition-all duration-300 ${selectionClassName}`}
                onClick={() => setSelectedDashboard(card.value)}
              >
                <div className={CARD_CONTAINER_CLASS}>
                  <div className="flex items-center justify-between mb-4 sm:mb-6">
                    <div className={card.iconWrapperClassName}>
                      <CardIcon className="h-6 w-6 sm:h-8 sm:w-8 text-white" />
                    </div>
                    {isSelected ? <CheckCircle className="h-5 w-5 sm:h-6 sm:w-6 text-blue-400" /> : null}
                  </div>

                  <h3 className="text-lg sm:text-xl font-bold text-white mb-2 sm:mb-3">{card.title}</h3>
                  <p className="text-white/70 text-sm sm:text-base mb-4 sm:mb-6">{card.description}</p>

                  <div className="space-y-2 text-sm text-white/60">
                    {card.features.map(feature => {
                      const FeatureIcon = feature.icon

                      return (
                        <div key={`${card.value}-${feature.label}`} className="flex items-center gap-2">
                          <FeatureIcon className="h-4 w-4" />
                          <span>{feature.label}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex items-center justify-center mb-6 sm:mb-8">
          <label className="flex items-center gap-2 sm:gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberChoice}
              onChange={(e) => setRememberChoice(e.target.checked)}
              className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600 bg-slate-700 border-slate-600 rounded focus:ring-blue-500"
            />
            <span className="text-white/80 text-sm sm:text-base">Remember my choice for future logins</span>
          </label>
        </div>

        <div className="flex flex-col gap-3 sm:gap-4 justify-center px-2 sm:px-0">
          <button
            onClick={onContinue}
            disabled={!selectedDashboard}
            className={`w-full sm:w-auto sm:mx-auto px-6 sm:px-8 py-3 rounded-xl font-semibold transition-all duration-300 text-sm sm:text-base ${selectedDashboard ? CONTINUE_BUTTON_ENABLED_CLASS : CONTINUE_BUTTON_DISABLED_CLASS
              }`}
          >
            {continueLabel}
          </button>

          <button
            onClick={clearPreference}
            className="w-full sm:w-auto sm:mx-auto px-5 sm:px-6 py-3 rounded-xl font-medium text-white/70 hover:text-white border border-slate-600 hover:border-slate-500 transition-all duration-300 text-sm sm:text-base"
          >
            Clear Saved Preference
          </button>
        </div>

        <div className="text-center mt-6 sm:mt-8 px-4">
          <p className="text-white/50 text-xs sm:text-sm">
            You can always switch between dashboards using the navigation menu.
          </p>
        </div>
      </div>
    </div>
  )
}
