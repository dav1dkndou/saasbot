'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Save, AlertCircle, Calendar } from 'lucide-react'
import { useChangeUserSubscription } from '@/features/super-admin'
import { apiInstance } from '@/lib/axios'

interface UserSubscription {
  id: string
  email: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
  created_at: string
}

interface EditSubscriptionModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (updatedUser: {
    id: string
    subscription_plan: string
    subscription_status: string
    subscription_expires_at: string | null
  }) => void
  onOptimisticUpdate: (updatedUser: {
    id: string
    subscription_plan: string
    subscription_status: string
    subscription_expires_at: string | null
  }) => void
  onRollback: () => void
  user: UserSubscription | null
}

interface SubscriptionPlan {
  id: string
  name: string
  slug: string
  price: number
  billing_cycle: string
  is_active: boolean
}

type SubscriptionFormData = {
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string
}

type UpdatableUser = {
  id: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
}

const formatCurrency = (value: number): string => {
  return new Intl.NumberFormat('id-ID').format(value)
}

function resolvePlanSlugForForm(planValue: string, plans: SubscriptionPlan[]): string {
  if (!planValue || plans.length === 0) return planValue

  const exactPlan = plans.find((plan) => plan.slug === planValue)
  if (exactPlan) return exactPlan.slug

  const basePlan = planValue.split('_')[0].split('-')[0].toLowerCase()
  const activeVariant = plans.find((plan) => plan.slug.toLowerCase().startsWith(`${basePlan}_`) && plan.is_active)
  if (activeVariant) return activeVariant.slug

  const fallbackVariant = plans.find((plan) => plan.slug.toLowerCase().includes(basePlan))
  return fallbackVariant?.slug || planValue
}

export function EditSubscriptionModal({ isOpen, onClose, onSuccess, onOptimisticUpdate, onRollback, user }: EditSubscriptionModalProps) {
  const [error, setError] = useState<string | null>(null)
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [formData, setFormData] = useState<SubscriptionFormData>({
    subscription_plan: '',
    subscription_status: 'active',
    subscription_expires_at: ''
  })

  const changeSubscriptionMutation = useChangeUserSubscription()

  useEffect(() => {
    const fetchPlans = async () => {
      try {
        const response = await apiInstance.get<SubscriptionPlan[]>('/api/super-admin/subscriptions/plans')
        setPlans(response.data || [])
      } catch (err) {
        console.error('Error fetching plans:', err)
      }
    }

    if (isOpen) {
      fetchPlans()
    }
  }, [isOpen])

  useEffect(() => {
    if (user) {
      const expiresAt = user.subscription_expires_at
        ? new Date(user.subscription_expires_at).toISOString().split('T')[0]
        : ''

      setFormData({
        subscription_plan: user.subscription_plan || '',
        subscription_status: user.subscription_status || 'active',
        subscription_expires_at: expiresAt
      })
    }
  }, [user])

  useEffect(() => {
    if (!isOpen || !user || plans.length === 0) return

    const resolvedSlug = resolvePlanSlugForForm(formData.subscription_plan || user.subscription_plan, plans)
    if (resolvedSlug !== formData.subscription_plan) {
      setFormData((prev) => ({ ...prev, subscription_plan: resolvedSlug }))
    }
  }, [isOpen, user, plans, formData.subscription_plan])

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!user) return

    setError(null)

    try {
      if (!formData.subscription_plan) {
        throw new Error('Plan subscription wajib dipilih')
      }

      const selectedPlan = plans.find((plan) => plan.slug === formData.subscription_plan)
      if (!selectedPlan) {
        throw new Error('Plan subscription tidak ditemukan')
      }

      if (!selectedPlan.is_active) {
        throw new Error('Plan nonaktif tidak dapat di-assign')
      }

      const expiresAt = formData.subscription_expires_at
        ? new Date(formData.subscription_expires_at).toISOString()
        : null

      const optimisticUser: UpdatableUser = {
        id: user.id,
        subscription_plan: formData.subscription_plan,
        subscription_status: formData.subscription_status,
        subscription_expires_at: expiresAt
      }

      onOptimisticUpdate(optimisticUser)

      const response = await changeSubscriptionMutation.mutateAsync({
        profile_id: user.id,
        subscription_plan: formData.subscription_plan,
        subscription_status: formData.subscription_status,
        subscription_expires_at: expiresAt
      })

      onSuccess({
        id: response.updated_user.id,
        subscription_plan: response.updated_user.subscription_plan,
        subscription_status: response.updated_user.subscription_status,
        subscription_expires_at: response.updated_user.subscription_expires_at
      })
      onClose()

    } catch (err) {
      onRollback()
      setError(err instanceof Error ? err.message : 'Gagal update subscription')
    }
  }

  if (!user) return null

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="relative w-full max-w-lg max-h-[90vh] overflow-hidden rounded-2xl bg-slate-800 border border-slate-700 shadow-2xl"
          >
            <div className="flex items-center justify-between p-6 border-b border-slate-700">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500 rounded-lg flex items-center justify-center">
                  <Calendar className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-semibold text-white">Edit Subscription</h2>
                  <p className="text-sm text-slate-400">{user.email}</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-2 hover:bg-slate-700 rounded-xl transition-colors"
              >
                <X className="w-5 h-5 text-white/70" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto max-h-[calc(90vh-140px)]">
              {error && (
                <div className="mb-6 p-4 bg-red-500/20 border border-red-500/30 rounded-xl">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400" />
                    <p className="text-red-400 text-sm">{error}</p>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="bg-slate-700/30 rounded-xl p-4">
                  <h3 className="text-white font-medium mb-2">Informasi User</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Email:</span>
                      <span className="text-white">{user.email}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">User ID:</span>
                      <span className="text-white font-mono">{user.id.slice(0, 8)}...</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Terdaftar:</span>
                      <span className="text-white">{new Date(user.created_at).toLocaleDateString('id-ID')}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Plan Subscription *
                  </label>
                  <select
                    value={formData.subscription_plan}
                    onChange={(e) => setFormData(prev => ({ ...prev, subscription_plan: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    required
                  >
                    <option value="">Pilih Plan</option>
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.slug} disabled={!plan.is_active}>
                        {plan.name} ({plan.billing_cycle}) - Rp {formatCurrency(plan.price)} {!plan.is_active ? '(inactive)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Status Subscription
                  </label>
                  <select
                    value={formData.subscription_status}
                    onChange={(e) => setFormData(prev => ({ ...prev, subscription_status: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="active">Active</option>
                    <option value="cancelled"> Cancelled</option>
                    <option value="expired">Expired</option>
                    <option value="suspended"> Suspended</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Tanggal Kedaluwarsa
                  </label>
                  <input
                    type="date"
                    value={formData.subscription_expires_at}
                    onChange={(e) => setFormData(prev => ({ ...prev, subscription_expires_at: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <p className="text-xs text-slate-400 mt-1">
                    Kosongkan untuk subscription tanpa batas waktu
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={changeSubscriptionMutation.isPending}
                  className="w-full bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white py-3 px-6 rounded-xl font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {changeSubscriptionMutation.isPending ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Simpan Perubahan
                    </>
                  )}
                </button>
              </form>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
