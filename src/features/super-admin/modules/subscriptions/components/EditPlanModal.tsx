'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Pencil, Save, AlertCircle, Plus } from 'lucide-react'
import { type SubscriptionPlan, useUpdatePlan } from '@/features/super-admin'

interface EditPlanModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  plan: SubscriptionPlan | null
}

interface PlanFormData {
  name: string
  slug: string
  price: string
  billing_cycle: 'monthly' | 'yearly' | 'permanent'
  features: string[]
  limits: {
    bots: number
    stores: number
    transactions: number
  }
  is_active: boolean
  platform_fee_percentage: number
  is_permanent: boolean
  can_withdraw: boolean
  can_auto_renew: boolean
  description: string
  badge_color: string
  sort_order: number
}

const defaultFormData: PlanFormData = {
  name: '',
  slug: '',
  price: '',
  billing_cycle: 'monthly',
  features: [''],
  limits: {
    bots: 1,
    stores: 1,
    transactions: 1000
  },
  is_active: true,
  platform_fee_percentage: 0,
  is_permanent: false,
  can_withdraw: true,
  can_auto_renew: true,
  description: '',
  badge_color: '#6B7280',
  sort_order: 0
}

export function EditPlanModal({ isOpen, onClose, onSuccess, plan }: EditPlanModalProps) {
  const [formData, setFormData] = useState<PlanFormData>(defaultFormData)
  const [error, setError] = useState<string | null>(null)
  const updatePlanMutation = useUpdatePlan()

  useEffect(() => {
    if (plan) {
      setFormData({
        name: plan.name,
        slug: plan.slug,
        price: plan.price.toString(),
        billing_cycle: plan.billing_cycle as 'monthly' | 'yearly',
        features: Array.isArray(plan.features) ? plan.features : [],
        limits: {
          bots: plan.limits?.bots ?? plan.limits?.max_bots ?? 1,
          stores: plan.limits?.stores ?? plan.limits?.max_products ?? 1,
          transactions: plan.limits?.transactions ?? plan.limits?.max_transactions_per_month ?? 1000
        },
        is_active: plan.is_active,
        platform_fee_percentage: plan.platform_fee_percentage,
        is_permanent: plan.is_permanent,
        can_withdraw: plan.can_withdraw,
        can_auto_renew: plan.can_auto_renew,
        description: plan.description || '',
        badge_color: plan.badge_color || '#6B7280',
        sort_order: plan.sort_order
      })
    }
  }, [plan])

  const formatNumber = (value: string): string => {
    const number = value.replace(/\D/g, '')
    return number.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  }

  const parseFormattedNumber = (value: string): number => Number.parseInt(value.replace(/\./g, '') || '0', 10)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    if (!plan) return

    try {
      if (!formData.name.trim()) throw new Error('Nama paket wajib diisi')
      if (!formData.slug.trim()) throw new Error('Slug paket wajib diisi')
      if (parseFormattedNumber(formData.price) < 0) throw new Error('Harga tidak boleh negatif')

      const cleanFeatures = formData.features.filter(f => f.trim() !== '')
      if (cleanFeatures.length === 0) throw new Error('Minimal 1 fitur harus diisi')

      const planData = {
        plan_id: plan.id,
        name: formData.name.trim(),
        slug: formData.slug.toLowerCase().trim(),
        price: parseFormattedNumber(formData.price),
        billing_cycle: formData.billing_cycle,
        features: cleanFeatures,
        limits: {
          bots: formData.limits.bots,
          stores: formData.limits.stores,
          transactions: formData.limits.transactions
        },
        is_active: formData.is_active,
        platform_fee_percentage: formData.platform_fee_percentage,
        is_permanent: formData.is_permanent,
        can_withdraw: formData.can_withdraw,
        can_auto_renew: formData.can_auto_renew,
        description: formData.description,
        badge_color: formData.badge_color,
        sort_order: formData.sort_order
      }

      await updatePlanMutation.mutateAsync(planData)

      onSuccess()
      onClose()

    } catch (err) {
      console.error('[EditPlanModal] Error updating plan:', err)
      setError(err instanceof Error ? err.message : 'Gagal mengupdate paket subscription')
    }
  }

  const addFeature = () => {
    setFormData(prev => ({
      ...prev,
      features: [...prev.features, '']
    }))
  }

  const updateFeature = (index: number, value: string) => {
    setFormData(prev => ({
      ...prev,
      features: prev.features.map((f, i) => i === index ? value : f)
    }))
  }

  const removeFeature = (index: number) => {
    setFormData(prev => ({
      ...prev,
      features: prev.features.filter((_, i) => i !== index)
    }))
  }

  const handleNameChange = (name: string) => {
    setFormData(prev => ({
      ...prev,
      name
    }))
  }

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
            className="relative w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl bg-slate-800 border border-slate-700 shadow-2xl"
          >
            <div className="flex items-center justify-between p-6 border-b border-slate-700">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg flex items-center justify-center">
                  <Pencil className="w-4 h-4 text-white" />
                </div>
                <h2 className="text-xl font-semibold text-white">Edit Paket Subscription</h2>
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Nama Paket *
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      placeholder="e.g. Pro Monthly"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Slug *
                    </label>
                    <input
                      type="text"
                      value={formData.slug}
                      onChange={(e) => setFormData(prev => ({ ...prev, slug: e.target.value }))}
                      className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      placeholder="pro_monthly"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Deskripsi
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent min-h-[80px]"
                    placeholder="Deskripsi singkat paket..."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Harga (IDR) *
                    </label>
                    <input
                      type="text"
                      value={formData.price}
                      onChange={(e) => setFormData(prev => ({ ...prev, price: formatNumber(e.target.value) }))}
                      className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      placeholder="80.000"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Billing Cycle
                    </label>
                    <select
                      value={formData.billing_cycle}
                      onChange={(e) => setFormData(prev => ({ ...prev, billing_cycle: e.target.value as 'monthly' | 'yearly' | 'permanent' }))}
                      className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                      <option value="permanent">Permanent (Free Plan)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Platform Fee (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={formData.platform_fee_percentage}
                      onChange={(e) => setFormData(prev => ({ ...prev, platform_fee_percentage: parseFloat(e.target.value) || 0 }))}
                      className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Badge Color (Hex)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={formData.badge_color}
                        onChange={(e) => setFormData(prev => ({ ...prev, badge_color: e.target.value }))}
                        className="h-[46px] w-[50px] bg-slate-700 border border-slate-600 rounded-xl p-1 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={formData.badge_color}
                        onChange={(e) => setFormData(prev => ({ ...prev, badge_color: e.target.value }))}
                        className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">
                      Urutan (Sort Order)
                    </label>
                    <input
                      type="number"
                      value={formData.sort_order}
                      onChange={(e) => setFormData(prev => ({ ...prev, sort_order: parseInt(e.target.value) || 0 }))}
                      className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Batas Penggunaan
                  </label>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-white/70 mb-1">Max Bots</label>
                      <input
                        type="number"
                        value={formData.limits.bots}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          limits: { ...prev.limits, bots: parseInt(e.target.value) || 0 }
                        }))}
                        className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm"
                        min="0"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-white/70 mb-1">Max Transaksi/Bulan</label>
                      <input
                        type="number"
                        value={formData.limits.transactions === -1 ? '' : formData.limits.transactions}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          limits: { ...prev.limits, transactions: e.target.value === '' ? -1 : parseInt(e.target.value) || 0 }
                        }))}
                        className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm"
                        placeholder="Unlimited"
                        min="0"
                      />
                      <p className="text-[10px] text-white/50 mt-1">Kosongkan untuk Unlimited</p>
                    </div>
                    <div>
                      <label className="block text-xs text-white/70 mb-1">Max Stores</label>
                      <input
                        type="number"
                        value={formData.limits.stores}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          limits: { ...prev.limits, stores: parseInt(e.target.value) || 0 }
                        }))}
                        className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm"
                        min="0"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <label className="block text-sm font-medium text-white">
                      Fitur *
                    </label>
                    <button
                      type="button"
                      onClick={addFeature}
                      className="text-purple-400 hover:text-purple-300 text-sm flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" />
                      Tambah Fitur
                    </button>
                  </div>
                  <div className="space-y-2">
                    {formData.features.map((feature, index) => (
                      <div key={index} className="flex gap-2">
                        <input
                          type="text"
                          value={feature}
                          onChange={(e) => updateFeature(index, e.target.value)}
                          className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                          placeholder={`Fitur ${index + 1}`}
                        />
                        {formData.features.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeFeature(index)}
                            className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded-lg transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-slate-700/30 p-4 rounded-xl border border-slate-700">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="is_active"
                      checked={formData.is_active}
                      onChange={(e) => setFormData(prev => ({ ...prev, is_active: e.target.checked }))}
                      className="w-4 h-4 text-purple-500 bg-slate-700 border-slate-600 rounded focus:ring-purple-500"
                    />
                    <label htmlFor="is_active" className="text-sm text-white cursor-pointer">
                      Aktifkan Paket
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="can_auto_renew"
                      checked={formData.can_auto_renew}
                      onChange={(e) => setFormData(prev => ({ ...prev, can_auto_renew: e.target.checked }))}
                      className="w-4 h-4 text-purple-500 bg-slate-700 border-slate-600 rounded focus:ring-purple-500"
                    />
                    <label htmlFor="can_auto_renew" className="text-sm text-white cursor-pointer">
                      Auto Renew
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="can_withdraw"
                      checked={formData.can_withdraw}
                      onChange={(e) => setFormData(prev => ({ ...prev, can_withdraw: e.target.checked }))}
                      className="w-4 h-4 text-purple-500 bg-slate-700 border-slate-600 rounded focus:ring-purple-500"
                    />
                    <label htmlFor="can_withdraw" className="text-sm text-white cursor-pointer">
                      Bisa Withdraw
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="is_permanent"
                      checked={formData.is_permanent}
                      onChange={(e) => setFormData(prev => ({ ...prev, is_permanent: e.target.checked }))}
                      className="w-4 h-4 text-purple-500 bg-slate-700 border-slate-600 rounded focus:ring-purple-500"
                    />
                    <label htmlFor="is_permanent" className="text-sm text-white cursor-pointer">
                      Paket Permanen
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={updatePlanMutation.isPending}
                  className="w-full bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white py-3 px-6 rounded-xl font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {updatePlanMutation.isPending ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Update Paket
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
