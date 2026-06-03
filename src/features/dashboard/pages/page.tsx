'use client'

import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
    Activity,
    AlertCircle,
    Bot,
    CheckCircle,
    Clock,
    CreditCard,
    Crown,
    RefreshCw,
    XCircle,
    Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { SubscriptionBanner, UsageStats } from '@/components/SubscriptionBanner'
import { ErrorBoundary, CompactErrorFallback } from '@/components/ErrorBoundary'
import { ResponsiveTable } from '@/components/ResponsiveTable'
import { TrialBanner } from '@/components/TrialBanner'
import { TrialExpiredModal } from '@/components/TrialExpiredModal'
import { UsageStatsCard, TrialExpiryBanner } from '@/components/SubscriptionLimitsBanner'
import { UpgradeModal } from '@/components/UpgradeModal'
import OnboardingBankModal from '@/components/OnboardingBankModal'
import { useAuth } from '@/contexts/auth'
import { useDashboardBotCount, formatBotCount, formatBotStatus } from '@/hooks/useBotStats'
import { useBankAccountStatus } from '@/hooks/useBankAccountStatus'
import { useSubscription } from '@/hooks/useSubscription'
import type { Database } from '@/lib/supabase'
import { usePublicSystemSettings } from '@/features/system-setting'
import { DigitalStoreStats } from '../components/DigitalStoreStats'
import { QuickActions } from '../components/QuickActions'
import { RevenueChart } from '../components/RevenueChart'
import { StatsCards } from '../components/StatsCards'
import { UsageLimitsCard } from '../components/UsageLimitsCard'

type PlanTarget = 'basic' | 'pro'
type TransactionStatus = 'pending' | 'completed' | 'cancelled' | 'failed'
type OrderPaymentStatus = 'paid' | 'confirmed' | 'failed' | 'pending' | null | undefined

type Transaction = {
    id: string
    order_id: string
    customer_name: string
    customer_telegram?: string
    total_amount: number
    status: TransactionStatus
    payment_method?: string
    created_at: string
    order_items?: Array<{
        product_name: string
        quantity: number
        price: number
    }>
}

type OrderCustomer = {
    first_name?: string | null
    last_name?: string | null
    username?: string | null
}

type OrderProduct = {
    name?: string | null
}

type OrderItem = {
    quantity?: number | null
    price?: number | null
    products?: OrderProduct | null
}

type OrderRecord = {
    id: string
    created_at: string
    payment_method?: string | null
    total_amount?: number | string | null
    telegram_user_id?: string | number | null
    payment_status?: OrderPaymentStatus
    status?: string | null
    customers?: OrderCustomer | null
    order_items?: OrderItem[] | null
}

type OpenUpgradeModalDetail = {
    targetPlan?: PlanTarget
}

type StatusMeta = {
    text: string
    badgeClassName: string
    icon: LucideIcon
}

const currencyFormatter = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
})

const timeFormatter = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
})

const dateFormatter = new Intl.DateTimeFormat('id-ID')

const statusMetaMap: Record<TransactionStatus, StatusMeta> = {
    completed: {
        text: 'Selesai',
        badgeClassName: 'bg-green-500/20 text-green-400',
        icon: CheckCircle,
    },
    pending: {
        text: 'Pending',
        badgeClassName: 'bg-yellow-500/20 text-yellow-400',
        icon: Clock,
    },
    failed: {
        text: 'Gagal',
        badgeClassName: 'bg-red-500/20 text-red-400',
        icon: XCircle,
    },
    cancelled: {
        text: 'Dibatalkan',
        badgeClassName: 'bg-gray-500/20 text-gray-400',
        icon: AlertCircle,
    },
}

const formatCurrency = (amount: number): string => currencyFormatter.format(amount)

const normalizeTransactionStatus = (order: Pick<OrderRecord, 'payment_status' | 'status'>): TransactionStatus => {
    if (order.payment_status === 'paid' || order.payment_status === 'confirmed') {
        return 'completed'
    }

    if (order.payment_status === 'failed') {
        return 'failed'
    }

    if (order.status === 'cancelled') {
        return 'cancelled'
    }

    if (order.status === 'delivered' || order.status === 'completed') {
        return 'completed'
    }

    return 'pending'
}

const formatLastUpdated = (value: Date): string => {
    const now = Date.now()
    const diffMinutes = Math.floor((now - value.getTime()) / (1000 * 60))

    if (diffMinutes < 1) {
        return 'Baru saja'
    }

    if (diffMinutes < 60) {
        return `${diffMinutes} menit lalu`
    }

    return timeFormatter.format(value)
}

const toTransaction = (order: OrderRecord): Transaction => {
    const customer = order.customers ?? {}
    const fullName = `${customer.first_name ?? ''} ${customer.last_name ?? ''}`.trim()
    const customerName =
        fullName ||
        customer.username ||
        `User ${String(order.telegram_user_id ?? '').slice(-4)}`

    return {
        id: order.id,
        order_id: order.id,
        customer_name: customerName,
        customer_telegram: customer.username ? `@${customer.username}` : undefined,
        total_amount: Number(order.total_amount ?? 0),
        status: normalizeTransactionStatus(order),
        payment_method: order.payment_method ?? 'Telegram Bot',
        created_at: order.created_at,
        order_items: (order.order_items ?? []).map((item) => ({
            product_name: item.products?.name ?? 'Unknown Product',
            quantity: item.quantity ?? 1,
            price: Number(item.price ?? 0),
        })),
    }
}

const getBotOnlineLabel = (activeBots: number): string => {
    if (activeBots > 0) {
        return `${formatBotStatus('active').label} - Bot aktif dan berjalan`
    }

    return `${formatBotStatus('inactive').label} - Belum ada bot aktif`
}

export default function DashboardPage() {
    const [showUpgradeModal, setShowUpgradeModal] = useState(false)
    const [upgradeTarget, setUpgradeTarget] = useState<PlanTarget>('basic')
    const [modalDismissed, setModalDismissed] = useState(false)
    const [lastUpdated, setLastUpdated] = useState(() => new Date())
    const [isRefreshing, setIsRefreshing] = useState(false)

    const { profile, isLoadingProfile, user } = useAuth()
    const { getSetting } = usePublicSystemSettings()
    const subscription = useSubscription()
    const queryClient = useQueryClient()
    const supabase = createClientComponentClient<Database>()

    const {
        activeBots,
        loading: botStatsLoading,
        error: botStatsError,
        refetch: refetchBotStats,
    } = useDashboardBotCount()

    const { data: bankStatusData } = useBankAccountStatus()
    const showBankOnboarding = bankStatusData?.success === true && bankStatusData?.data?.completed === false

    const {
        data: transactions = [],
        isLoading: transactionsLoading,
        refetch: refetchTransactions,
    } = useQuery<Transaction[]>({
        queryKey: ['dashboard', 'recent-transactions', user?.id],
        enabled: Boolean(user?.id),
        staleTime: 3 * 60 * 1000,
        refetchOnWindowFocus: false,
        queryFn: async (): Promise<Transaction[]> => {
            if (!user?.id) {
                return []
            }

            const { data: orders, error } = await supabase
                .from('orders')
                .select(`
          *,
          order_items (
            *,
            products (name, category, product_type)
          ),
          stores!inner (user_id, name),
          customers (
            telegram_id,
            first_name,
            last_name,
            username
          )
        `)
                .eq('stores.user_id', user.id)
                .order('created_at', { ascending: false })
                .limit(5)

            if (error || !orders) {
                return []
            }

            return (orders as OrderRecord[]).map(toTransaction)
        },
    })

    const isBusyRefreshing = isRefreshing || transactionsLoading || botStatsLoading

    const handleUpgradeClick = (targetPlan: PlanTarget) => {
        setUpgradeTarget(targetPlan)
        setShowUpgradeModal(true)
        setModalDismissed(false)
    }

    const handleBankOnboardingSuccess = () => {
        queryClient.invalidateQueries({ queryKey: ['bank-account-status'] })
    }

    const handleRefresh = async () => {
        if (isRefreshing) {
            return
        }

        setIsRefreshing(true)

        try {
            await Promise.all([
                queryClient.refetchQueries({ queryKey: ['dashboard'], type: 'active' }),
                queryClient.refetchQueries({ queryKey: ['bank-account-status'], type: 'active' }),
                refetchTransactions(),
                refetchBotStats(),
            ])
            setLastUpdated(new Date())
        } finally {
            setIsRefreshing(false)
        }
    }

    useEffect(() => {
        const handleOpenUpgradeModal = (event: Event) => {
            const detail = (event as CustomEvent<OpenUpgradeModalDetail>).detail
            const targetPlan: PlanTarget = detail?.targetPlan === 'basic' ? 'basic' : 'pro'
            handleUpgradeClick(targetPlan)
        }

        window.addEventListener('openUpgradeModal', handleOpenUpgradeModal as EventListener)

        return () => {
            window.removeEventListener('openUpgradeModal', handleOpenUpgradeModal as EventListener)
        }
    }, [])

    if (isLoadingProfile) {
        return (
            <div className="flex items-center justify-center min-h-[60vh] px-4">
                <div className="text-center">
                    <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-4" />
                    <p className="text-slate-400">Loading dashboard...</p>
                </div>
            </div>
        )
    }

    const ActiveStatusIcon = statusMetaMap.completed.icon

    return (
        <div className="space-y-4 sm:space-y-5 lg:space-y-6 max-w-[1600px] mx-auto">
            <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl p-4 sm:p-5 lg:p-6">
                <div className="flex flex-col gap-4">
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-xl lg:text-2xl xl:text-3xl font-bold text-white mb-1 sm:mb-2 leading-tight">
                            Dashboard {getSetting('site_name', 'RuncubesApps')}
                        </h1>
                        <p className="text-gray-400 text-xs sm:text-sm lg:text-base truncate">
                            Selamat datang, {profile?.full_name || profile?.email}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1.5 sm:mt-2">
                            <Clock className="w-3 h-3 text-gray-500 flex-shrink-0" />
                            <span className="text-gray-500 text-[11px] sm:text-xs">
                                Update terakhir: {formatLastUpdated(lastUpdated)}
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                        {subscription.hasSubscription && subscription.planSlug === 'basic' && (
                            <button
                                type="button"
                                onClick={() => handleUpgradeClick('pro')}
                                className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-3 sm:px-4 py-2 rounded-lg font-medium inline-flex items-center gap-1.5 sm:gap-2 transition-all hover:shadow-lg hover:shadow-purple-500/25 text-xs sm:text-sm active:scale-95"
                            >
                                <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                                <span>Upgrade Pro</span>
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={handleRefresh}
                            disabled={isRefreshing}
                            className="bg-blue-500/90 hover:bg-blue-600 text-white px-3 sm:px-4 py-2 rounded-lg font-medium inline-flex items-center gap-1.5 sm:gap-2 transition-all disabled:opacity-50 text-xs sm:text-sm active:scale-95"
                        >
                            <RefreshCw
                                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0 ${isBusyRefreshing ? 'animate-spin' : ''}`}
                            />
                            <span>{isRefreshing ? 'Merefresh...' : 'Refresh'}</span>
                        </button>
                    </div>
                </div>
            </div>

            <TrialBanner onUpgradeClick={() => handleUpgradeClick('pro')} />
            <TrialExpiryBanner />
            <SubscriptionBanner className="" />

            <ErrorBoundary fallback={CompactErrorFallback}>
                <StatsCards />
            </ErrorBoundary>

            <ErrorBoundary fallback={CompactErrorFallback}>
                <DigitalStoreStats />
            </ErrorBoundary>

            <ErrorBoundary fallback={CompactErrorFallback}>
                <QuickActions />
            </ErrorBoundary>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 lg:gap-5">
                <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl p-4 sm:p-5 lg:p-6">
                    <div className="flex items-center justify-between mb-3 sm:mb-4">
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                            <div
                                className={`p-1.5 sm:p-2 rounded-lg flex-shrink-0 ${subscription.planSlug === 'pro' ? 'bg-purple-500/20' : 'bg-blue-500/20'}`}
                            >
                                {subscription.planSlug === 'pro' ? (
                                    <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
                                ) : (
                                    <CreditCard className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400" />
                                )}
                            </div>
                            <h3 className="text-sm sm:text-base font-semibold text-white truncate">Subscription</h3>
                        </div>
                        {subscription.isOnTrial && (
                            <span className="bg-green-500/20 text-green-400 px-2 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-medium flex-shrink-0">
                                Trial
                            </span>
                        )}
                    </div>

                    <div
                        className={`text-lg sm:text-xl lg:text-2xl font-bold mb-1 sm:mb-1.5 truncate ${subscription.planSlug === 'pro' ? 'text-purple-400' : 'text-blue-400'}`}
                    >
                        {subscription.planName || 'No Plan'}
                    </div>
                    <p className="text-gray-400 text-xs sm:text-sm mb-3 sm:mb-4 leading-relaxed">
                        {subscription.isOnTrial
                            ? `${subscription.daysUntilTrialEnd} hari trial tersisa`
                            : subscription.status?.subscription?.plan?.price != null
                                ? `${formatCurrency(Number(subscription.status.subscription.plan.price))}/bulan`
                                : 'Tidak ada subscription aktif'}
                    </p>

                    {subscription.hasSubscription && (
                        <div className="space-y-2">
                            {subscription.planSlug === 'basic' && (
                                <button
                                    type="button"
                                    onClick={() => handleUpgradeClick('pro')}
                                    className="w-full bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white py-2 sm:py-2.5 px-4 rounded-lg font-medium flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-purple-500/25 transition-all text-sm active:scale-[0.98]"
                                >
                                    <Crown className="w-4 h-4" />
                                    Upgrade ke Pro
                                </button>
                            )}

                            {subscription.planSlug === 'pro' && (
                                <div className="bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/30 text-purple-300 py-2 sm:py-2.5 px-4 rounded-lg font-medium flex items-center justify-center gap-2 text-sm">
                                    <ActiveStatusIcon className="w-4 h-4 text-purple-400" />
                                    Pro Plan Active
                                </div>
                            )}

                            {!subscription.planSlug && (
                                <div className="space-y-2">
                                    <button
                                        type="button"
                                        onClick={() => handleUpgradeClick('basic')}
                                        className="w-full bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white py-2 sm:py-2.5 px-4 rounded-lg font-medium flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-blue-500/25 transition-all text-sm active:scale-[0.98]"
                                    >
                                        <Zap className="w-4 h-4" />
                                        Mulai Trial Basic
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleUpgradeClick('pro')}
                                        className="w-full bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white py-2 sm:py-2.5 px-4 rounded-lg font-medium flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-purple-500/25 transition-all text-sm active:scale-[0.98]"
                                    >
                                        <Crown className="w-4 h-4" />
                                        Mulai Trial Pro
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl p-4 sm:p-5 lg:p-6">
                    <div className="flex items-center justify-between mb-3 sm:mb-4">
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                            <div className="p-1.5 sm:p-2 rounded-lg bg-blue-500/20 flex-shrink-0">
                                <Bot className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400" />
                            </div>
                            <h3 className="text-sm sm:text-base font-semibold text-white truncate">Bot Status</h3>
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                            {botStatsLoading ? (
                                <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" />
                            ) : activeBots > 0 ? (
                                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                            ) : (
                                <div className="w-2 h-2 bg-gray-400 rounded-full" />
                            )}
                            <span className="text-[10px] sm:text-xs text-gray-500">
                                {botStatsLoading ? '' : activeBots > 0 ? 'Online' : 'Offline'}
                            </span>
                        </div>
                    </div>

                    <div className="text-lg sm:text-xl lg:text-2xl font-bold text-blue-400 mb-1 sm:mb-1.5">
                        {botStatsLoading ? (
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                                <span className="text-sm text-gray-400">Loading...</span>
                            </div>
                        ) : botStatsError ? (
                            <span className="text-red-400 text-sm">Error</span>
                        ) : (
                            formatBotCount(activeBots)
                        )}
                    </div>

                    <p className="text-gray-400 text-xs sm:text-sm leading-relaxed">
                        {botStatsLoading
                            ? 'Memuat data bot...'
                            : botStatsError
                                ? 'Gagal memuat data bot'
                                : getBotOnlineLabel(activeBots)}
                    </p>

                    {botStatsError && (
                        <button
                            type="button"
                            onClick={refetchBotStats}
                            className="mt-3 text-xs text-blue-400 hover:text-blue-300 transition-colors underline underline-offset-2"
                        >
                            Coba lagi
                        </button>
                    )}
                </div>
            </div>

            <ErrorBoundary fallback={CompactErrorFallback}>
                <UsageLimitsCard />
            </ErrorBoundary>

            {subscription.hasSubscription && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <UsageStatsCard
                        type="bots"
                        current={subscription.botUsage.current}
                        limit={subscription.botUsage.limit}
                        percentage={subscription.botUsage.percentage}
                        planName={subscription.planName || 'Free'}
                    />
                </div>
            )}

            <ErrorBoundary fallback={CompactErrorFallback}>
                <RevenueChart />
            </ErrorBoundary>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 lg:gap-6">
                <div className="lg:col-span-2 order-1">
                    <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl p-4 sm:p-5 lg:p-6">
                        <h3 className="text-base sm:text-lg lg:text-xl font-semibold mb-3 sm:mb-4 flex items-center gap-2 text-white">
                            <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 flex-shrink-0" />
                            Transaksi Terakhir
                        </h3>

                        <div className="-mx-1 sm:mx-0">
                            <ResponsiveTable
                                columns={[
                                    {
                                        key: 'customer_name',
                                        label: 'Customer',
                                        sortable: true,
                                        render: (value: string) => <span className="font-medium text-white text-sm">{value}</span>,
                                    },
                                    {
                                        key: 'created_at',
                                        label: 'Tanggal',
                                        sortable: true,
                                        mobileHidden: true,
                                        render: (value: string) => (
                                            <span className="text-gray-400 text-sm">{dateFormatter.format(new Date(value))}</span>
                                        ),
                                    },
                                    {
                                        key: 'status',
                                        label: 'Status',
                                        sortable: true,
                                        render: (value: string) => {
                                            const status = value as TransactionStatus
                                            const meta = statusMetaMap[status] ?? statusMetaMap.pending
                                            const StatusIcon = meta.icon

                                            return (
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-medium ${meta.badgeClassName}`}
                                                >
                                                    <StatusIcon className="w-4 h-4" />
                                                    <span>{meta.text}</span>
                                                </span>
                                            )
                                        },
                                    },
                                    {
                                        key: 'total_amount',
                                        label: 'Total',
                                        sortable: true,
                                        render: (value: number) => (
                                            <span className="font-bold text-white text-sm">{formatCurrency(value)}</span>
                                        ),
                                    },
                                ]}
                                data={transactions}
                                loading={transactionsLoading}
                                emptyMessage="Belum ada transaksi"
                                mobileCardView
                            />
                        </div>
                    </div>
                </div>

                <div className="order-2">
                    <ErrorBoundary fallback={CompactErrorFallback}>
                        <UsageStats onUpgradeClick={handleUpgradeClick} />
                    </ErrorBoundary>
                </div>
            </div>

            <UpgradeModal
                isOpen={showUpgradeModal}
                onClose={() => {
                    setShowUpgradeModal(false)
                    setModalDismissed(false)
                }}
                targetPlan={upgradeTarget}
            />

            {showBankOnboarding && (
                <OnboardingBankModal
                    isOpen={showBankOnboarding}
                    onSuccess={handleBankOnboardingSuccess}
                    userFullName={profile?.full_name || ''}
                />
            )}

            <TrialExpiredModal isOpen={!modalDismissed} onClose={() => setModalDismissed(true)} />
        </div>
    )
}
