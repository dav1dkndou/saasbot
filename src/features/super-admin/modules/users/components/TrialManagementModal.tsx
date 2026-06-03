'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { X, Crown, Clock, AlertTriangle } from 'lucide-react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { apiInstance } from '@/lib/axios'
import { logTrialDeactivationAttempt, reportTrialError } from '@/lib/trial-debug'

interface Plan {
  id: string
  name: string
  slug: string
  price: number
  billing_cycle: 'monthly' | 'yearly'
  features: string[]
  is_active: boolean
}

type AvailablePlan = { slug: string; name: string }

interface TrialManagementModalProps {
  isOpen: boolean
  onClose: () => void
  userId: string
  userEmail: string
  action: 'activate' | 'deactivate'
  isTrialActive?: boolean
  trialEndsAt?: string | null
  hasEverHadTrial?: boolean
  currentPlan?: string
  availablePlans?: AvailablePlan[]
}

const getErrorMessage = (error: unknown, action: 'activate' | 'deactivate') => {
  if (error instanceof Error) {
    return error.message
  }

  return `Gagal ${action === 'activate' ? 'mengaktifkan' : 'menonaktifkan'} trial`
}

export function TrialManagementModal({
  isOpen,
  onClose,
  userId,
  userEmail,
  action,
  isTrialActive = false,
  trialEndsAt = null,
  hasEverHadTrial = false,
  currentPlan = 'free',
  availablePlans = []
}: TrialManagementModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<string>('')
  const [plans, setPlans] = useState<Plan[]>([])
  const [plansLoading, setPlansLoading] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [mounted, setMounted] = useState(false)
  const supabase = useMemo(() => createClientComponentClient(), [])

  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  useEffect(() => {
    const fetchPlans = async () => {
      if (!isOpen || action === 'deactivate') return

      if (availablePlans.length > 0) {
        const hydratedPlans: Plan[] = availablePlans.map((plan) => ({
          id: plan.slug,
          name: plan.name,
          slug: plan.slug,
          price: 0,
          billing_cycle: plan.slug.includes('yearly') ? 'yearly' : 'monthly',
          features: [],
          is_active: true
        }))

        setPlans(hydratedPlans)
        setSelectedPlan(currentPlan && currentPlan !== 'free' ? currentPlan : hydratedPlans[0]?.slug || '')
        setPlansLoading(false)
        return
      }

      setPlansLoading(true)
      try {
        const { data, error } = await supabase
          .from('subscription_plans')
          .select('id, name, slug, price, billing_cycle, features, is_active')
          .eq('is_active', true)
          .order('price', { ascending: true })

        if (error) {
          console.error('Error fetching plans:', error)
          toast.error('Gagal memuat daftar plan')
          return
        }

        setPlans(data || [])
        if (data && data.length > 0) {
          const hasCurrentPlan = currentPlan ? data.some((plan) => plan.slug === currentPlan) : false
          setSelectedPlan(hasCurrentPlan ? currentPlan : data[0].slug)
        }
      } catch (error) {
        console.error('Error fetching plans:', error)
        toast.error('Terjadi kesalahan saat memuat plan')
      } finally {
        setPlansLoading(false)
      }
    }

    fetchPlans()
  }, [isOpen, action, supabase, availablePlans, currentPlan])

  if (!isOpen || !mounted) return null

  const handleSubmit = async () => {
    setIsLoading(true)
    try {
      logTrialDeactivationAttempt(userId, userEmail, action, {
        selectedPlan,
        isTrialActive,
        trialEndsAt,
        hasEverHadTrial
      })

      const payload = {
        userId,
        action,
        planSlug: action === 'deactivate' ? currentPlan : selectedPlan
      }

      const { data } = await apiInstance.post(
        '/api/super-admin/users/trial-management',
        payload
      )

      toast.success(data.message || `Trial berhasil ${action === 'activate' ? 'diaktifkan' : 'dinonaktifkan'}!`)
      onClose()

      setTimeout(() => {
        window.location.reload()
      }, 1000)
    } catch (error) {
      console.error(` [TrialManagementModal] Error ${action} trial:`, error)
      reportTrialError(`${action}_trial`, error, {
        userId,
        userEmail,
        selectedPlan,
        isTrialActive,
        trialEndsAt
      })

      toast.error(getErrorMessage(error, action))
    } finally {
      setIsLoading(false)
    }
  }

  const getTrialInfo = () => {
    if (action === 'deactivate') {
      const daysLeft = trialEndsAt
        ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)))
        : 0

      return {
        title: 'Hentikan Trial',
        description: `Menghentikan trial aktif untuk ${userEmail}`,
        details: [
          `• Trial saat ini: ${daysLeft} hari tersisa`,
          '• User akan kehilangan akses premium',
          '• Kembali ke akun gratis',
          '• Tidak dapat diundo'
        ],
        buttonText: 'Hentikan Trial',
        buttonClass: 'bg-red-600 hover:bg-red-700 text-white'
      }
    }

    const isRetrial = hasEverHadTrial
    return {
      title: isRetrial ? 'Berikan Trial Ulang' : 'Berikan Trial',
      description: `${isRetrial ? 'Memberikan trial ulang' : 'Memberikan trial pertama'} untuk ${userEmail}`,
      details: [
        '• Akses premium 7 hari gratis',
        '• Semua fitur premium tersedia',
        '• Bot unlimited dan fitur advanced',
        '• User akan mendapat notifikasi'
      ],
      buttonText: `Mulai Trial ${plans.find(p => p.slug === selectedPlan)?.name || selectedPlan.toUpperCase()}`,
      buttonClass: 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white'
    }
  }

  const info = getTrialInfo()

  const modalContent = (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-slate-900 rounded-xl sm:rounded-2xl border border-slate-700/50 w-full max-w-sm sm:max-w-md lg:max-w-lg shadow-2xl max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-700/50">
          <h2 className="text-lg sm:text-xl font-bold text-white pr-2">{info.title}</h2>
          <button
            onClick={onClose}
            className="p-1.5 sm:p-2 hover:bg-slate-800 rounded-lg transition-colors flex-shrink-0"
            disabled={isLoading}
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
          <div className="bg-slate-800/50 rounded-xl p-3 sm:p-4 border border-slate-700/30">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white font-medium text-sm sm:text-base flex-shrink-0">
                {userEmail.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-white font-medium text-sm sm:text-base truncate">{userEmail}</div>
                <div className="text-xs text-slate-400">
                  Current Plan: {currentPlan?.toUpperCase() || 'FREE'}
                  {isTrialActive && ' (Trial Active)'}
                </div>
              </div>
            </div>
          </div>

          <div className="text-slate-300 text-sm">
            {info.description}
          </div>

          {action === 'activate' && (
            <div className="space-y-3">
              <label className="text-sm font-medium text-slate-300">Pilih Plan Trial:</label>

              {plansLoading ? (
                <div className="flex items-center justify-center py-6 sm:py-8">
                  <Clock className="w-4 h-4 sm:w-5 sm:h-5 animate-spin text-blue-400 mr-2" />
                  <span className="text-slate-400 text-sm sm:text-base">Memuat daftar plan...</span>
                </div>
              ) : plans.length === 0 ? (
                <div className="text-center py-6 sm:py-8 text-slate-400">
                  <AlertTriangle className="w-6 h-6 sm:w-8 sm:h-8 mx-auto mb-2" />
                  <p className="text-sm sm:text-base">Tidak ada plan tersedia</p>
                </div>
              ) : (
                <div className={`grid gap-2 sm:gap-3 ${plans.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  {plans.map((plan) => {
                    const isSelected = selectedPlan === plan.slug
                    const borderColor = isSelected
                      ? plan.slug.includes('pro') ? 'border-purple-500 bg-purple-500/10 text-purple-400'
                        : plan.slug.includes('basic') ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                          : 'border-green-500 bg-green-500/10 text-green-400'
                      : 'border-slate-600 hover:border-slate-500 text-slate-300'

                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlan(plan.slug)}
                        className={`p-3 sm:p-4 rounded-lg sm:rounded-xl border-2 transition-all ${borderColor}`}
                        disabled={isLoading}
                      >
                        <div className="text-center">
                          <div className="font-medium text-sm sm:text-base">{plan.name}</div>
                          {plan.price > 0 && (
                            <div className="text-xs opacity-75 mb-1">
                              {new Intl.NumberFormat('id-ID', {
                                style: 'currency',
                                currency: 'IDR',
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 0
                              }).format(plan.price)}
                              <span className="text-slate-500">/{plan.billing_cycle === 'monthly' ? 'bulan' : 'tahun'}</span>
                            </div>
                          )}
                          {plan.features.length > 0 && <div className="text-xs opacity-60">{plan.features.length} fitur</div>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <div className="bg-slate-800/30 rounded-xl p-3 sm:p-4 border border-slate-700/20">
            <div className="flex items-start space-x-2 sm:space-x-3 mb-3">
              {action === 'deactivate' ? (
                <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-orange-400 flex-shrink-0 mt-0.5" />
              ) : (
                <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 flex-shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white mb-2">
                  {action === 'deactivate' ? 'Konsekuensi:' : 'Benefit Yang Didapat:'}
                </div>
                <ul className="text-xs sm:text-sm text-slate-300 space-y-1">
                  {info.details.map((detail, index) => (
                    <li key={index}>{detail}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {action === 'deactivate' && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 sm:p-4">
              <div className="flex items-center space-x-2 text-red-400">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span className="text-sm font-medium">Peringatan!</span>
              </div>
              <p className="text-red-300 text-xs sm:text-sm mt-1">
                Tindakan ini tidak dapat dibatalkan. User akan langsung kehilangan akses premium.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 p-4 sm:p-6 border-t border-slate-700/50">
          <button
            onClick={onClose}
            className="px-4 py-2.5 sm:py-2 text-slate-400 hover:text-white transition-colors text-sm sm:text-base order-2 sm:order-1"
            disabled={isLoading}
          >
            Batal
          </button>
          <button
            onClick={handleSubmit}
            className={`px-4 sm:px-6 py-2.5 sm:py-2 rounded-lg font-medium transition-all flex items-center justify-center space-x-2 ${info.buttonClass} disabled:opacity-50 disabled:cursor-not-allowed text-sm sm:text-base order-1 sm:order-2`}
            disabled={isLoading || (action === 'activate' && !selectedPlan)}
          >
            {isLoading ? (
              <>
                <Clock className="w-4 h-4 animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <>
                {action === 'deactivate' ? (
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <Crown className="w-4 h-4 flex-shrink-0" />
                )}
                <span className="truncate">{info.buttonText}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )

  return createPortal(modalContent, document.body)
}
