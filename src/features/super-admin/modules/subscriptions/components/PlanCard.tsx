'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { type SubscriptionPlan, useUpdatePlan } from '@/features/super-admin'

interface PlanCardProps {
  plan: SubscriptionPlan
  onEditClick?: (plan: SubscriptionPlan) => void
  onDeleteClick?: (plan: SubscriptionPlan) => void
}

export function PlanCard({ plan, onEditClick, onDeleteClick }: PlanCardProps) {
  const updatePlanMutation = useUpdatePlan()
  const [planName, setPlanName] = useState(plan.name)
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly' | 'permanent'>(plan.billing_cycle)
  const [formattedPrice, setFormattedPrice] = useState(plan.price.toLocaleString('id-ID'))
  const [planSlug, setPlanSlug] = useState(plan.slug)

  const formatNumber = (value: string): string => {
    const number = value.replace(/\D/g, '')
    return number.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  }

  const parseFormattedNumber = (value: string): number => {
    return Number.parseInt(value.replace(/\./g, '') || '0', 10)
  }

  const generateSlug = (name: string): string => {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
  }

  const getDisplayName = (slug: string): string => {
    return slug.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase())
  }

  useEffect(() => {
    setPlanName(plan.name)
    setBillingCycle(plan.billing_cycle)
    setFormattedPrice(formatNumber(plan.price.toString()))
    setPlanSlug(plan.slug)
  }, [plan])

  const handlePlanNameChange = (newName: string) => {
    setPlanName(newName)
    setPlanSlug(generateSlug(newName))
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    await updatePlanMutation.mutateAsync({
      plan_id: plan.id,
      name: planName,
      slug: planSlug,
      price: parseFormattedNumber(formattedPrice),
      billing_cycle: billingCycle
    })
  }

  const handleEditClick = () => {
    if (onEditClick) {
      onEditClick(plan)
    }
  }

  const handleDeleteClick = () => {
    if (onDeleteClick) {
      onDeleteClick(plan)
    }
  }

  const isUpdating = updatePlanMutation.isPending
  const normalizedSlug = plan.slug.toLowerCase()
  const badgeText = plan.name || getDisplayName(plan.slug)
  const badgeClass = normalizedSlug.includes('pro')
    ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
    : normalizedSlug.includes('basic')
      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
      : normalizedSlug.includes('free') || plan.price === 0
        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
        : 'bg-slate-500/20 text-slate-300 border border-slate-500/30'

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm text-white space-y-3 sm:space-y-4 hover:border-slate-600/50 transition-all duration-300">
      <div className="flex items-center justify-between">
        <div className="text-slate-400 text-xs sm:text-sm font-medium uppercase tracking-wider">{getDisplayName(planSlug)}</div>
        <div className={`px-2 py-1 rounded-full text-xs font-medium ${badgeClass}`}>{badgeText}</div>
      </div>

      <div className="text-xl sm:text-2xl font-bold text-white">Rp {new Intl.NumberFormat('id-ID').format(parseFormattedNumber(formattedPrice))}</div>

      <div className="text-xs text-slate-400">per {billingCycle}</div>

      <div className="space-y-2 pt-2">
        <div className="grid grid-cols-1 gap-2">
          <input
            type="text"
            value={planName}
            onChange={e => handlePlanNameChange(e.target.value)}
            className="w-full rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2 text-sm text-white focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors"
            placeholder="Nama Plan"
            disabled={isUpdating}
          />

          <input
            type="text"
            value={formattedPrice}
            onChange={e => setFormattedPrice(formatNumber(e.target.value))}
            className="w-full rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2 text-sm text-white focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors"
            placeholder="Harga (40.000)"
            disabled={isUpdating}
          />

          <select
            value={billingCycle}
            onChange={e => setBillingCycle(e.target.value as 'monthly' | 'yearly' | 'permanent')}
            className="w-full rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2 text-sm text-white focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors"
            disabled={isUpdating}
            title="Pilih periode billing"
          >
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
            <option value="permanent">Permanent (Free Plan)</option>
          </select>

          <div className="grid grid-cols-1 gap-2">
            <button
              type="submit"
              disabled={isUpdating}
              className="w-full px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-600/50 text-white text-sm font-medium transition-colors flex items-center justify-center"
            >
              {isUpdating ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                  Updating...
                </>
              ) : (
                'Update Plan'
              )}
            </button>

            <button
              type="button"
              onClick={handleEditClick}
              disabled={isUpdating}
              className="w-full px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:bg-amber-600/50 text-white text-sm font-medium transition-colors flex items-center justify-center"
            >
              Edit Detail
            </button>

            <button
              type="button"
              onClick={handleDeleteClick}
              disabled={isUpdating}
              className="w-full px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-red-600/50 text-white text-sm font-medium transition-colors flex items-center justify-center"
            >
              Hapus Plan
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}
