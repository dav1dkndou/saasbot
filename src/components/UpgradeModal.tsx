'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { Crown, Check, Package, Rocket, FileText } from 'lucide-react'
import { useSubscription } from '@/hooks/useSubscription'
import { useSubscriptionPlans } from '@/hooks/useSubscriptionPlans'
import { ResponsiveModal } from './ResponsiveModal'
import { toast } from 'sonner'

interface UpgradeModalProps {
  isOpen: boolean
  onClose: () => void
  targetPlan?: 'basic' | 'pro'
  feature?: string
}

export function UpgradeModal({ isOpen, onClose, targetPlan = 'pro', feature }: UpgradeModalProps) {
  const router = useRouter()
  const {
    planName,
    planSlug,
    isOnTrial,
    createPayment,
    isCreatingPayment
  } = useSubscription()

  const {
    plans: rawPlans,
    loading: plansLoading,
    error: plansError,
    getPlanBySlug,
    getActivePlans,
    getFreePlan
  } = useSubscriptionPlans()

  const [selectedPlan, setSelectedPlan] = useState<string>(targetPlan)
  const [selectedBillingCycle, setSelectedBillingCycle] = useState<'monthly' | 'yearly'>('monthly')

  useEffect(() => {
    setSelectedPlan(targetPlan)
  }, [targetPlan])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }

    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [isOpen])

  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleEscKey)
    }

    return () => {
      document.removeEventListener('keydown', handleEscKey)
    }
  }, [isOpen, onClose])

  const planTier = useCallback((slug: string) => slug.split('_')[0], [])

  const activePlans = useMemo(() => getActivePlans(), [getActivePlans])
  const rawPlanCycleBySlug = useMemo(() => {
    const map = new Map<string, string>()
    rawPlans.forEach((plan) => {
      map.set(plan.slug, plan.billing_cycle || 'monthly')
    })
    return map
  }, [rawPlans])

  const filteredPlans = useMemo(() => {
    return activePlans.filter((plan) => {
      const planCycle = rawPlanCycleBySlug.get(plan.slug) || 'monthly'
      return planCycle === selectedBillingCycle
    })
  }, [activePlans, rawPlanCycleBySlug, selectedBillingCycle])

  const resolvedPlanSlug = useMemo(() => {
    if (selectedPlan.includes('_')) return selectedPlan
    const match = filteredPlans.find((p) => p.slug.startsWith(`${selectedPlan}_`))
    return match?.slug ?? `${selectedPlan}_${selectedBillingCycle}`
  }, [filteredPlans, selectedBillingCycle, selectedPlan])

  const fallbackPlan = useMemo(() => {
    const isProTier = selectedPlan.includes('pro')
    const proPrice = getPlanBySlug('pro_monthly')?.price || getPlanBySlug('pro')?.price || 80000
    const basicPrice = getPlanBySlug('basic_monthly')?.price || getPlanBySlug('basic')?.price || 40000

    return {
      name: isProTier ? 'Pro Plan' : 'Basic Plan',
      price: isProTier ? proPrice : basicPrice,
      features: isProTier
        ? ['3 Bot Telegram', 'Unlimited transaksi']
        : ['2 Bot Telegram', '10.000 transaksi/bulan', 'Payment Gateway'],
      color: isProTier ? 'from-purple-500 to-pink-500' : 'from-blue-500 to-blue-600'
    }
  }, [getPlanBySlug, selectedPlan])

  const currentSelectedPlan = useMemo(() => {
    return getPlanBySlug(resolvedPlanSlug) || fallbackPlan
  }, [fallbackPlan, getPlanBySlug, resolvedPlanSlug])

  const hasActiveSubscription = planName && planName !== 'No Plan' && !isOnTrial
  const currentPlanSlug = hasActiveSubscription ? (planSlug || 'none') : 'none'

  const selectedTier = planTier(selectedPlan)
  const currentTier = planTier(currentPlanSlug)
  const isUpgrade = selectedTier === 'pro' && currentTier === 'basic'
  const isDowngrade = selectedTier === 'basic' && currentTier === 'pro'
  const isNewSubscription = !hasActiveSubscription

  const isCurrentPlan = useCallback((slug: string) => {
    if (!hasActiveSubscription) return false
    return slug === currentPlanSlug || planTier(slug) === planTier(currentPlanSlug)
  }, [currentPlanSlug, hasActiveSubscription, planTier])

  const handleUpgrade = useCallback(async function executeUpgrade() {
    try {
      const actualPlanSlug = resolvedPlanSlug as Parameters<typeof createPayment>[0]
      const payment = await createPayment(actualPlanSlug)
      const paymentRecord = payment as unknown as Record<string, unknown>
      const maybeRefId = typeof paymentRecord.ref_id === 'string' ? paymentRecord.ref_id : undefined
      const maybeSakurupiahTrxId = typeof paymentRecord.sakurupiah_trx_id === 'string' ? paymentRecord.sakurupiah_trx_id : undefined

      if (payment.fallback || payment.isTimeout) {
        toast.warning('Payment Gateway Delay', {
          description: payment.userMessage || 'Payment gateway is experiencing delays. Your request has been recorded.',
          duration: 8000,
          action: {
            label: 'Contact Support',
            onClick: () => window.open(`mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@runcubesapps.id'}?subject=Payment%20Issue&body=Transaction%20ID:%20` + payment.transaction_id)
          }
        })
        return
      }

      const resolvedInvoiceId = [
        payment.invoice,
        payment.trx_id,
        maybeRefId,
        maybeSakurupiahTrxId,
      ].find((value) => {
        if (typeof value !== 'string') return false
        const normalized = value.trim().toLowerCase()
        return normalized.length > 0 && normalized !== 'undefined' && normalized !== 'null'
      })

      if (resolvedInvoiceId) {
        toast.success('Payment Created', {
          description: 'Redirecting to payment page...',
          duration: 2000
        })
        onClose()
        router.push(`/subscription/invoice/${resolvedInvoiceId}`)
      } else {
        throw new Error('Invoice ID tidak ditemukan dari gateway. Silakan coba lagi atau hubungi support.')
      }

    } catch (error) {
      console.error('Payment creation error:', error)
      const errorMessage = error instanceof Error ? error.message : String(error)

      if (errorMessage?.includes('503') || errorMessage?.includes('temporarily unavailable')) {
        toast.error(' Payment Gateway Bermasalah', {
          description: 'Sistem pembayaran sedang mengalami gangguan. Tim teknis sedang menangani masalah ini.',
          duration: 10000,
          action: {
            label: ' Diagnostic',
            onClick: () => {
              window.open('/api/debug/payment-gateway', '_blank')
            }
          }
        })
      } else if (errorMessage?.includes('timeout') || errorMessage?.includes('delays')) {
        toast.error('Payment Gateway Timeout', {
          description: 'Payment gateway sedang mengalami keterlambatan. Silakan coba lagi dalam beberapa menit.',
          duration: 6000,
          action: {
            label: 'Retry',
            onClick: () => {
              void executeUpgrade()
            }
          }
        })
      } else if (errorMessage?.includes('network') || errorMessage?.includes('fetch')) {
        toast.error('Network Error', {
          description: 'Periksa koneksi internet Anda dan coba lagi.',
          duration: 4000,
          action: {
            label: 'Retry',
            onClick: () => {
              void executeUpgrade()
            }
          }
        })
      } else if (errorMessage?.includes('401') || errorMessage?.includes('Authentication')) {
        toast.error('Authentication Error', {
          description: 'Masalah autentikasi. Silakan refresh halaman dan coba lagi.',
          duration: 6000,
          action: {
            label: 'Check Config',
            onClick: () => {
              window.open('/api/debug/environment', '_blank')
            }
          }
        })
      } else {
        toast.error('Payment Creation Failed', {
          description: errorMessage || 'Gagal membuat pembayaran. Silakan coba lagi dalam beberapa saat.',
          duration: 4000,
          action: {
            label: 'Retry',
            onClick: () => {
              void executeUpgrade()
            }
          }
        })
      }
    }
  }, [createPayment, onClose, resolvedPlanSlug, router])

  const actionText = useMemo(() => {
    const selectedPlanName = currentSelectedPlan?.name || 'Plan'
    const displayPrice = currentSelectedPlan?.price || 0

    if (isNewSubscription) return `Bayar ${selectedPlanName} - Rp ${displayPrice.toLocaleString('id-ID')}`
    if (isOnTrial) return `Bayar & Upgrade ke ${selectedPlanName}`
    if (isUpgrade) return `Upgrade ke ${selectedPlanName}`
    if (isDowngrade) return `Downgrade ke ${selectedPlanName}`
    return `Bayar ${selectedPlanName}`
  }, [currentSelectedPlan?.name, currentSelectedPlan?.price, isDowngrade, isNewSubscription, isOnTrial, isUpgrade])

  const isSelectedPlanCurrent = isCurrentPlan(resolvedPlanSlug)
  const freePlan = getFreePlan()

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pilih Plan Upgrade"
      size="lg"
      className="upgrade-modal"
      contentClassName="bg-slate-900 border-slate-700"
    >
      <div className="mb-6">
        <p className="text-white/60 text-sm">
          {feature ? `Untuk menggunakan: ${feature}` : 'Pilih plan yang sesuai dengan kebutuhan Anda'}
        </p>
      </div>

      {plansLoading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
          <span className="ml-3 text-white/70">Loading plans...</span>
        </div>
      )}

      {plansError && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 mb-6">
          <p className="text-red-400 text-sm">
            Error loading plans: {plansError}
          </p>
        </div>
      )}

      {!plansLoading && !plansError && activePlans.length > 0 && (
        <div className="flex items-center justify-center mb-6">
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-1 flex gap-1">
            <button
              onClick={() => setSelectedBillingCycle('monthly')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${selectedBillingCycle === 'monthly'
                ? 'bg-blue-500 text-white shadow-lg'
                : 'text-white/70 hover:text-white hover:bg-slate-700/50'
                }`}
            >
              Bulanan
            </button>
            <button
              onClick={() => setSelectedBillingCycle('yearly')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${selectedBillingCycle === 'yearly'
                ? 'bg-blue-500 text-white shadow-lg'
                : 'text-white/70 hover:text-white hover:bg-slate-700/50'
                }`}
            >
              Tahunan
              <span className="ml-1 text-xs bg-green-500/20 text-green-400 px-2 py-0.5 rounded-full">
                Hemat 17%
              </span>
            </button>
          </div>
        </div>
      )}

      {!plansLoading && !plansError && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div
            className={`relative p-4 rounded-xl border-2 transition-all duration-300 ${currentPlanSlug === 'free' || (!hasActiveSubscription && !isOnTrial)
              ? 'border-green-500/50 bg-green-500/5'
              : 'border-slate-600 bg-slate-800/50 opacity-60'
              }`}
          >
            {(currentPlanSlug === 'free' || (!hasActiveSubscription && !isOnTrial)) && (
              <div className="absolute -top-2 -left-2 bg-gradient-to-r from-green-500 to-green-600 text-white text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 shadow-lg">
                <Check className="w-3 h-3" />
                Active
              </div>
            )}

            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-slate-500 to-slate-600 flex items-center justify-center">
                <Package className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1">
                <h3 className="text-white font-semibold">Free Plan</h3>
                <p className="text-white/60 text-sm">Gratis</p>
              </div>
            </div>

            <div className="space-y-2">
              {freePlan?.features.slice(0, 4).map((planFeature, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-400 flex-shrink-0" />
                  <span className="text-white/70 text-sm">{planFeature}</span>
                </div>
              ))}
              {(freePlan?.features.length || 0) > 4 && (
                <p className="text-white/50 text-xs mt-2">
                  +{(freePlan?.features.length || 0) - 4} fitur lainnya
                </p>
              )}
            </div>
          </div>

          {filteredPlans.map((plan) => {
            const isSelected = !isCurrentPlan(plan.slug) && (
              selectedPlan === plan.slug ||
              (plan.slug.startsWith(`${planTier(selectedPlan)}_`) && planTier(selectedPlan) === planTier(plan.slug))
            )

            return (
              <div
                key={plan.slug}
                onClick={() => !isCurrentPlan(plan.slug) && setSelectedPlan(plan.slug)}
                className={`relative p-4 rounded-xl border-2 transition-all duration-300 ${isCurrentPlan(plan.slug)
                  ? 'border-blue-500/50 bg-blue-500/5'
                  : isSelected
                    ? 'border-blue-500 bg-blue-500/10 ring-2 ring-blue-500/20 shadow-lg shadow-blue-500/20 cursor-pointer hover:scale-[1.02]'
                    : 'border-slate-600 hover:border-slate-500 bg-slate-800/50 hover:bg-slate-800/70 cursor-pointer hover:scale-[1.02]'
                  }`}
              >
                {isCurrentPlan(plan.slug) && (
                  <div className="absolute -top-2 -left-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 shadow-lg">
                    <Check className="w-3 h-3" />
                    Active
                  </div>
                )}

                {plan.popular && !isCurrentPlan(plan.slug) && (
                  <div className="absolute -top-2 -right-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs px-2 py-1 rounded-full font-medium shadow-lg">
                    Popular
                  </div>
                )}

                {isSelected && (
                  <div className="absolute -top-2 -right-2 bg-blue-500 text-white text-xs px-2 py-1 rounded-full font-medium">
                    Dipilih
                  </div>
                )}

                <div className="flex items-center gap-3 mb-3">
                  <div className={`w-10 h-10 rounded-lg bg-gradient-to-r ${plan.color || 'from-blue-500 to-blue-600'} flex items-center justify-center`}>
                    {plan.slug.includes('basic') ? (
                      <Package className="w-5 h-5 text-white" />
                    ) : plan.slug.includes('pro') ? (
                      <Rocket className="w-5 h-5 text-white" />
                    ) : (
                      <FileText className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div className="flex-1">
                    <h3 className="text-white font-semibold">{plan.name}</h3>
                    <p className="text-white/60 text-sm">
                      Rp {plan.price.toLocaleString('id-ID')}/{selectedBillingCycle === 'yearly' ? 'tahun' : 'bulan'}
                    </p>
                  </div>
                  {isSelected && (
                    <div className="text-blue-400">
                      <Check className="w-5 h-5" />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {plan.features.slice(0, 3).map((planFeature, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-blue-400 flex-shrink-0" />
                      <span className="text-white/70 text-sm">{planFeature}</span>
                    </div>
                  ))}
                  {plan.features.length > 3 && (
                    <p className="text-white/50 text-xs mt-2">
                      +{plan.features.length - 3} fitur lainnya
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {!plansLoading && !plansError && activePlans.length === 0 && (
        <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-4 mb-6">
          <p className="text-yellow-400 text-sm">
            No subscription plans available. Using default plan configuration.
          </p>
          <div className="mt-3 p-3 bg-slate-700/50 rounded-lg">
            <h3 className="text-white font-semibold">{fallbackPlan.name}</h3>
            <p className="text-white/60 text-sm">Rp {fallbackPlan.price.toLocaleString('id-ID')}/bulan</p>
            <div className="mt-2 space-y-1">
              {fallbackPlan.features.map((planFeature, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="text-green-400"></span>
                  <span className="text-white/70 text-sm">{planFeature}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <motion.button
        type="button"
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        onClick={handleUpgrade}
        disabled={isCreatingPayment || isSelectedPlanCurrent}
        className="w-full bg-gradient-to-r from-blue-500 to-blue-600 text-white py-4 px-6 rounded-xl font-semibold flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-blue-500/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isCreatingPayment ? (
          <>
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            Processing...
          </>
        ) : isSelectedPlanCurrent ? (
          <>
            <Check className="w-5 h-5" />
            Your Active Plan
          </>
        ) : (
          <>
            {selectedPlan.includes('pro') && <Crown className="w-5 h-5" />}
            {actionText}
          </>
        )}
      </motion.button>
    </ResponsiveModal>
  )
}
