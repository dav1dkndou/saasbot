'use client'

import { motion } from 'framer-motion'
import { Check, CheckCircle, Gift, Rocket, Sparkles, Star, TrendingUp, Zap } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
    defaultPricingPlans,
    getBaseSlug,
    getPlanColor,
    getPlanDescription,
    getPlanIconKey,
    planIcons,
    type PricingPlan
} from '@/constant/global'

type ApiPlansResponse = {
    success: boolean
    plans?: unknown[]
    error?: string
}

type BillingCycle = PricingPlan['billing_cycle']
type PlanLimits = PricingPlan['limits']

const PRICE_UNIT_DIVISOR = 1000
const DEFAULT_TRIAL_DAYS = 7
const DEFAULT_BADGE_COLOR = '#6B7280'
const DEFAULT_DESCRIPTION = 'Paket subscription untuk bisnis Anda'
const PLAN_CARD_BASE_CLASS = 'relative bg-slate-800/40 backdrop-blur-sm border rounded-3xl p-8 transition-all duration-300 hover:scale-105'
const PLAN_CARD_POPULAR_CLASS = 'border-blue-500/50 shadow-2xl shadow-blue-500/25'
const PLAN_CARD_NORMAL_CLASS = 'border-slate-700/50 hover:border-slate-600/50'

const toRecord = (value: unknown): Record<string, unknown> | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null
    }

    return value as Record<string, unknown>
}

const toNumber = (value: unknown, fallback = 0): number => {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value
    }

    if (typeof value === 'string') {
        const parsed = Number(value)
        return Number.isFinite(parsed) ? parsed : fallback
    }

    return fallback
}

const toStringValue = (value: unknown, fallback = ''): string => {
    if (typeof value === 'string') {
        const trimmed = value.trim()
        return trimmed.length > 0 ? trimmed : fallback
    }

    return fallback
}

const toBoolean = (value: unknown, fallback = false): boolean => {
    if (typeof value === 'boolean') {
        return value
    }

    return fallback
}

const toStringArray = (value: unknown): string[] => {
    if (!Array.isArray(value)) {
        return []
    }

    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

const parsePlanLimits = (value: unknown): PlanLimits => {
    if (!value) {
        return {}
    }

    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value)
            const parsedRecord = toRecord(parsed)
            return parsedRecord ?? {}
        } catch {
            return {}
        }
    }

    const record = toRecord(value)
    return record ?? {}
}

const normalizeBillingCycle = (value: unknown): BillingCycle => {
    return value === 'yearly' ? 'yearly' : 'monthly'
}

const normalizePlan = (value: unknown, index: number): PricingPlan | null => {
    const record = toRecord(value)
    if (!record) {
        return null
    }

    const slug = toStringValue(record.slug, `plan-${index + 1}`)
    const billingCycle = normalizeBillingCycle(record.billing_cycle)
    const name = toStringValue(record.name, slug)
    const id = toStringValue(record.id, `${slug}_${billingCycle}`)

    return {
        id,
        name,
        slug,
        price: toNumber(record.price),
        billing_cycle: billingCycle,
        features: toStringArray(record.features),
        limits: parsePlanLimits(record.limits),
        is_active: toBoolean(record.is_active, true),
        created_at: toStringValue(record.created_at, new Date().toISOString()),
        trial_days: toNumber(record.trial_days, DEFAULT_TRIAL_DAYS),
        is_permanent: toBoolean(record.is_permanent),
        platform_fee_percentage: toNumber(record.platform_fee_percentage),
        description: toStringValue(record.description, '') || null,
        badge_color: toStringValue(record.badge_color, DEFAULT_BADGE_COLOR)
    }
}

const normalizePlans = (plans: unknown): PricingPlan[] => {
    if (!Array.isArray(plans)) {
        return []
    }

    return plans
        .map((plan, index) => normalizePlan(plan, index))
        .filter((plan): plan is PricingPlan => plan !== null)
}

const getPlanPair = (plans: PricingPlan[], planSlug: string) => {
    const baseSlug = getBaseSlug(planSlug)

    const monthlyPlan = plans.find(plan => getBaseSlug(plan.slug) === baseSlug && plan.billing_cycle === 'monthly')
    const yearlyPlan = plans.find(plan => getBaseSlug(plan.slug) === baseSlug && plan.billing_cycle === 'yearly')

    return { monthlyPlan, yearlyPlan }
}

const calculateDiscount = (monthlyPlan?: PricingPlan, yearlyPlan?: PricingPlan) => {
    if (!monthlyPlan || !yearlyPlan) {
        return 0
    }

    const monthlyTotal = monthlyPlan.price * 12
    const yearlyTotal = yearlyPlan.price
    if (monthlyTotal <= yearlyTotal) {
        return 0
    }

    return Math.round(((monthlyTotal - yearlyTotal) / monthlyTotal) * 100)
}

const getOverallDiscount = (plans: PricingPlan[]) => {
    const baseSlugs = [...new Set(plans.map(plan => getBaseSlug(plan.slug)))]

    let totalDiscount = 0
    let validDiscounts = 0

    baseSlugs.forEach(baseSlug => {
        const monthlyPlan = plans.find(plan => getBaseSlug(plan.slug) === baseSlug && plan.billing_cycle === 'monthly')
        const yearlyPlan = plans.find(plan => getBaseSlug(plan.slug) === baseSlug && plan.billing_cycle === 'yearly')
        const discount = calculateDiscount(monthlyPlan, yearlyPlan)

        if (discount > 0) {
            totalDiscount += discount
            validDiscounts += 1
        }
    })

    return validDiscounts > 0 ? Math.round(totalDiscount / validDiscounts) : 0
}

const formatPrice = (price: number) => Math.round(price / PRICE_UNIT_DIVISOR)

const getDisplayPlans = (plans: PricingPlan[], isYearly: boolean) => {
    const filteredPlans = plans.filter(plan => (isYearly ? plan.billing_cycle === 'yearly' : plan.billing_cycle === 'monthly'))

    if (filteredPlans.length > 0) {
        return filteredPlans
    }

    return plans.filter(plan => plan.billing_cycle === 'monthly')
}

const getTransactionLimitValue = (plan: PricingPlan) => {
    const transactionPerMonth = toNumber(plan.limits?.transactions_per_month, NaN)
    if (Number.isFinite(transactionPerMonth)) {
        return transactionPerMonth
    }

    const transactions = toNumber(plan.limits?.transactions, 0)
    return transactions
}

const getPlanBadge = (baseSlug: string, isPermanent: boolean): ReactNode => {
    if (baseSlug === 'free' || isPermanent) {
        return (
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                <span className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-4 py-2 rounded-full text-sm font-semibold shadow-lg flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5" />
                    Gratis Selamanya
                </span>
            </div>
        )
    }

    if (baseSlug === 'pro') {
        return (
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                <span className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-4 py-2 rounded-full text-sm font-semibold shadow-lg flex items-center gap-1.5">
                    <Rocket className="w-3.5 h-3.5" />
                    Paling Laku
                </span>
            </div>
        )
    }

    if (baseSlug === 'basic') {
        return (
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                <span className="bg-gradient-to-r from-blue-500 to-blue-600 text-white px-4 py-2 rounded-full text-sm font-semibold shadow-lg flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" />
                    Starter
                </span>
            </div>
        )
    }

    return null
}

const getPlanBenefits = (baseSlug: string) => {
    const isProPlan = baseSlug === 'pro'

    if (isProPlan) {
        return ['Solusi lengkap untuk bisnis yang berkembang', 'Multi-store & integrasi H2H']
    }

    return ['Sempurna untuk memulai bisnis digital', 'Setup mudah dalam 5 menit']
}

export function PricingSection() {
    const [plans, setPlans] = useState<PricingPlan[]>([])
    const [isYearly, setIsYearly] = useState(false)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        let isActive = true

        const fetchPlans = async () => {
            try {
                const { apiInstance } = await import('@/lib/axios')
                const { data } = await apiInstance.get<ApiPlansResponse>('/api/plans')

                const normalizedPlans = data.success ? normalizePlans(data.plans) : []
                if (!isActive) {
                    return
                }

                setPlans(normalizedPlans.length > 0 ? normalizedPlans : defaultPricingPlans)
            } catch {
                if (isActive) {
                    setPlans(defaultPricingPlans)
                }
            } finally {
                if (isActive) {
                    setLoading(false)
                }
            }
        }

        fetchPlans()

        return () => {
            isActive = false
        }
    }, [])

    const overallDiscount = useMemo(() => getOverallDiscount(plans), [plans])
    const displayPlans = useMemo(() => getDisplayPlans(plans, isYearly), [plans, isYearly])

    if (loading) {
        return (
            <section className="py-20 px-4 sm:px-6 lg:px-8 relative">
                <div className="relative z-10 max-w-7xl mx-auto">
                    <div className="text-center mb-16">
                        <div className="animate-pulse">
                            <div className="h-12 bg-slate-700 rounded w-64 mx-auto mb-4" />
                            <div className="h-6 bg-slate-700 rounded w-96 mx-auto" />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-16 max-w-5xl mx-auto">
                        {[1, 2].map(index => (
                            <div key={index} className="animate-pulse bg-slate-800/40 border border-slate-700/50 rounded-3xl p-8">
                                <div className="h-64 bg-slate-700 rounded" />
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        )
    }

    if (!loading && plans.length === 0) {
        return (
            <section className="py-20 px-4 sm:px-6 lg:px-8 relative">
                <div className="relative z-10 max-w-7xl mx-auto">
                    <div className="text-center">
                        <h2 className="text-3xl md:text-5xl font-bold text-white mb-6">
                            <span className="bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">Pricing Plans</span>
                        </h2>
                        <p className="text-lg text-white/70 max-w-2xl mx-auto mb-8">
                            Maaf, pricing plans sedang dalam maintenance. Silakan coba lagi nanti.
                        </p>
                        <div className="bg-yellow-500/20 border border-yellow-500/30 rounded-xl p-6 max-w-md mx-auto">
                            <p className="text-yellow-400 text-sm">Data pricing tidak dapat dimuat. Tim teknis sedang mengatasi masalah ini.</p>
                        </div>
                    </div>
                </div>
            </section>
        )
    }

    return (
        <section id="pricing" className="py-20 px-4 sm:px-6 lg:px-8 relative">
            <div className="absolute inset-0">
                <div className="absolute top-1/3 left-1/3 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl" />
                <div className="absolute bottom-1/3 right-1/3 w-96 h-96 bg-pink-500/10 rounded-full blur-3xl" />
            </div>

            <div className="relative z-10 max-w-7xl mx-auto">
                <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6 }}
                    viewport={{ once: true }}
                    className="text-center mb-16"
                >
                    <h2 className="text-3xl md:text-5xl font-bold text-white mb-6">
                        <span className="bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">Simple Pricing</span>
                    </h2>
                    <p className="text-lg text-white/70 max-w-2xl mx-auto">Pilih paket yang tepat untuk kebutuhan bisnis Anda</p>
                    <p className="text-lg text-white/80 max-w-2xl mx-auto mb-8">Upgrade kapan saja tanpa komitmen.</p>

                    <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.5, delay: 0.1 }}
                        viewport={{ once: true }}
                        className="flex items-center justify-center gap-4 mb-8"
                    >
                        <span className={`text-sm font-medium ${!isYearly ? 'text-white' : 'text-white/60'}`}>Bulanan</span>
                        <button
                            type="button"
                            onClick={() => setIsYearly(prev => !prev)}
                            aria-label={`Switch to ${isYearly ? 'monthly' : 'yearly'} billing`}
                            className="relative w-14 h-7 bg-slate-700 rounded-full transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                        >
                            <div
                                className={`absolute top-0.5 w-6 h-6 bg-white rounded-full shadow-md transform transition-transform duration-300 ${isYearly ? 'translate-x-7' : 'translate-x-0.5'
                                    }`}
                            />
                        </button>
                        <span className={`text-sm font-medium ${isYearly ? 'text-white' : 'text-white/60'}`}>Tahunan</span>
                        {isYearly && overallDiscount > 0 ? (
                            <span className="bg-green-500/20 text-green-400 px-2 py-1 rounded-full text-xs font-medium">Hemat {overallDiscount}%</span>
                        ) : null}
                    </motion.div>

                    <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.5, delay: 0.2 }}
                        viewport={{ once: true }}
                        className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-500/20 to-blue-500/20 backdrop-blur-sm border border-white/20 rounded-full px-6 py-2"
                    >
                        <Star className="w-4 h-4 text-blue-400" />
                        <span className="text-white/90 text-sm font-medium">30 Hari Garansi Uang Kembali</span>
                    </motion.div>
                </motion.div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-16 max-w-5xl mx-auto">
                    {displayPlans.map((plan, index) => {
                        const baseSlug = getBaseSlug(plan.slug)
                        const isPopular = baseSlug === 'pro'
                        const isFree = baseSlug === 'free' || plan.is_permanent
                        const displayPrice = formatPrice(plan.price)
                        const period = isYearly ? '/tahun' : '/bulan'
                        const { monthlyPlan, yearlyPlan } = getPlanPair(plans, plan.slug)
                        const planDiscount = calculateDiscount(monthlyPlan, yearlyPlan)
                        const planBenefits = getPlanBenefits(baseSlug)
                        const iconKey = getPlanIconKey(plan.slug)
                        const Icon = planIcons[iconKey]

                        return (
                            <motion.div
                                key={plan.id}
                                initial={{ opacity: 0, y: 30 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.6, delay: index * 0.1 }}
                                viewport={{ once: true }}
                                whileHover={{ scale: 1.02 }}
                                className={`${PLAN_CARD_BASE_CLASS} ${isPopular ? PLAN_CARD_POPULAR_CLASS : PLAN_CARD_NORMAL_CLASS}`}
                            >
                                {getPlanBadge(baseSlug, plan.is_permanent)}

                                <div className="text-center mb-8">
                                    <div className={`bg-gradient-to-br ${getPlanColor(plan.slug)} w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 text-2xl`}>
                                        <Icon className="w-7 h-7 text-white" />
                                    </div>
                                    <h3 className="text-2xl font-bold text-white mb-2">{plan.name}</h3>
                                    <p className="text-white/70 mb-4">{plan.description || getPlanDescription(plan.slug) || DEFAULT_DESCRIPTION}</p>

                                    <div className="flex items-baseline justify-center gap-1">
                                        <span className="text-sm text-white/60">Rp</span>
                                        <span className="text-4xl font-bold text-white">{displayPrice}</span>
                                        <span className="text-sm text-white/60">.000{period}</span>
                                    </div>

                                    {!isFree && !isYearly && plan.price > 0 ? (
                                        <div className="mt-2">
                                            <p className="text-blue-400 text-sm font-medium">Hanya Rp {Math.round(plan.price / 30).toLocaleString('id-ID')}/hari</p>
                                        </div>
                                    ) : null}

                                    {!isFree && isYearly ? (
                                        <div className="mt-2">
                                            {monthlyPlan ? (
                                                <>
                                                    <p className="text-green-400 text-sm font-medium flex items-center justify-center gap-1">
                                                        <TrendingUp className="w-3.5 h-3.5" />
                                                        Hemat Rp {((monthlyPlan.price * 12) - plan.price).toLocaleString('id-ID')}.000/tahun
                                                    </p>
                                                    <p className="text-white/50 text-xs mt-1">vs paket bulanan ({planDiscount}% lebih murah)</p>
                                                </>
                                            ) : (
                                                <>
                                                    <p className="text-green-400 text-sm font-medium flex items-center justify-center gap-1">
                                                        <TrendingUp className="w-3.5 h-3.5" />
                                                        Hemat hingga 20%
                                                    </p>
                                                    <p className="text-white/50 text-xs mt-1">vs paket bulanan</p>
                                                </>
                                            )}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="space-y-4 mb-6">
                                    {plan.features.length > 0 ? (
                                        plan.features.map((feature, featureIndex) => (
                                            <div key={`${plan.id}-feature-${featureIndex}`} className="flex items-start gap-3">
                                                <div className="bg-green-500/20 rounded-full p-1 flex-shrink-0 mt-0.5">
                                                    <Check className="w-3 h-3 text-green-400" />
                                                </div>
                                                <span className="text-white/80 text-sm">{feature}</span>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="text-center py-4">
                                            <p className="text-white/50 text-sm">Fitur akan segera diupdate</p>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-2 mb-6 p-4 bg-green-500/10 border border-green-500/20 rounded-xl">
                                    <h4 className="text-green-400 text-sm font-medium mb-2 flex items-center gap-1.5">
                                        <Sparkles className="w-3.5 h-3.5" />
                                        Keuntungan:
                                    </h4>
                                    {planBenefits.map(benefit => (
                                        <div key={`${plan.id}-${benefit}`} className="flex items-start gap-2">
                                            <span className="text-green-400 text-xs mt-1">•</span>
                                            <span className="text-green-300/80 text-xs">{benefit}</span>
                                        </div>
                                    ))}
                                </div>

                                <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => {
                                        window.location.href = '/auth/register'
                                    }}
                                    className={`w-full py-3.5 px-6 rounded-xl font-semibold transition-all duration-300 flex items-center justify-center gap-2 shadow-lg ${isPopular
                                            ? 'bg-gradient-to-r from-blue-500 to-purple-500 text-white hover:shadow-blue-500/25'
                                            : 'bg-white/10 text-white hover:bg-white/20'
                                        }`}
                                >
                                    <Rocket className="w-4 h-4" />
                                    Mulai Sekarang
                                </motion.button>

                                <p className="text-white/50 text-xs text-center mt-2">Tidak perlu kartu kredit • Cancel kapan saja</p>
                            </motion.div>
                        )
                    })}
                </div>

                {displayPlans.length > 1 ? (
                    <motion.div
                        initial={{ opacity: 0, y: 30 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6 }}
                        viewport={{ once: true }}
                        className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-3xl p-8 mb-16"
                    >
                        <h3 className="text-2xl font-bold text-white mb-8 text-center flex flex-col items-center gap-2">
                            <span>Perbandingan Fitur</span>
                            <span className="text-blue-400 text-lg font-normal">{isYearly ? 'Paket Tahunan' : 'Paket Bulanan'}</span>
                        </h3>

                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr className="border-b border-white/20">
                                        <th className="text-left text-white/80 py-4 px-4">Fitur</th>
                                        {displayPlans.map(plan => (
                                            <th key={plan.id} className="text-center text-white/80 py-4 px-4">
                                                {plan.name}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="text-sm">
                                    <tr className="border-b border-white/10">
                                        <td className="py-3 px-4 text-white/80">Harga {isYearly ? 'per Tahun' : 'per Bulan'}</td>
                                        {displayPlans.map(plan => (
                                            <td key={`${plan.id}-price`} className="py-3 px-4 text-center text-white/70">
                                                Rp {formatPrice(plan.price)}.000
                                            </td>
                                        ))}
                                    </tr>
                                    <tr className="border-b border-white/10">
                                        <td className="py-3 px-4 text-white/80">Transaksi per Bulan</td>
                                        {displayPlans.map(plan => {
                                            const transactionLimit = getTransactionLimitValue(plan)
                                            const isUnlimited = transactionLimit === -1

                                            return (
                                                <td key={`${plan.id}-transactions`} className="py-3 px-4 text-center text-white/70">
                                                    {isUnlimited ? (
                                                        <span className="text-green-400 font-medium">Unlimited</span>
                                                    ) : (
                                                        <span className="text-blue-400 font-medium">{transactionLimit.toLocaleString('id-ID')}</span>
                                                    )}
                                                </td>
                                            )
                                        })}
                                    </tr>
                                    <tr className="border-b border-white/10">
                                        <td className="py-3 px-4 text-white/80">Bot Telegram</td>
                                        {displayPlans.map(plan => {
                                            const botLimit = toNumber(plan.limits?.bots, 1)

                                            return (
                                                <td key={`${plan.id}-bots`} className="py-3 px-4 text-center text-white/70">
                                                    {botLimit === -1 ? 'Unlimited' : `${botLimit} bot`}
                                                </td>
                                            )
                                        })}
                                    </tr>
                                    <tr className="border-b border-white/10">
                                        <td className="py-3 px-4 text-white/80">Payment Gateway</td>
                                        {displayPlans.map(plan => (
                                            <td key={`${plan.id}-payment-gateway`} className="py-3 px-4 text-center">
                                                <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                                            </td>
                                        ))}
                                    </tr>
                                    <tr className="border-b border-white/10">
                                        <td className="py-3 px-4 text-white/80">Auto Delivery</td>
                                        {displayPlans.map(plan => (
                                            <td key={`${plan.id}-auto-delivery`} className="py-3 px-4 text-center">
                                                <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                                            </td>
                                        ))}
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </motion.div>
                ) : null}
            </div>
        </section>
    )
}
