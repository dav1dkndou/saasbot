import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

type SubscriptionPlanRow = {
    name: string | null
    slug: string | null
    price: number | null
    billing_cycle: string | null
    features: unknown
}

type UserSubscriptionRow = {
    id: string
    status: string | null
    is_trial: boolean | null
    trial_started_at: string | null
    trial_ends_at: string | null
    current_period_start: string | null
    current_period_end: string | null
    auto_renew: boolean | null
    payment_failure_count: number | null
    created_at: string
    subscription_plans: SubscriptionPlanRow | SubscriptionPlanRow[] | null
}

type ProfileRow = {
    id: string
    user_id: string | null
    email: string | null
    full_name: string | null
    phone: string | null
    company_name: string | null
    avatar_url: string | null
    balance: number | null
    total_spent: number | null
    created_at: string
    updated_at: string
    user_subscriptions: UserSubscriptionRow[] | null
}

type BotRow = {
    id: string
} & Record<string, unknown>

type ProductRow = {
    id: string
    name: string | null
    price: number | null
    stock_quantity: number | null
    product_variants: unknown[] | null
}

type OrderUsageRow = {
    total_amount: number | null
    created_at: string
}

type DetailResponseData = {
    id: string
    user_id: string | null
    email: string | null
    full_name: string | null
    phone: string | null
    company_name: string | null
    avatar_url: string | null
    balance: number
    total_spent: number
    created_at: string
    updated_at: string
    subscription: {
        plan_name: string
        plan_slug: string
        price: number | null | undefined
        billing_cycle: string | null | undefined
        features: unknown
        status: string
        current_period_start: string | null | undefined
        current_period_end: string | null | undefined
        auto_renew: boolean | null | undefined
        is_trial: boolean
        trial_started_at: string | null | undefined
        trial_ends_at: string | null | undefined
        payment_failure_count: number
        subscription_created_at: string | undefined
    }
    bots: BotRow[]
    products: Array<{
        id: string
        name: string | null
        price: number | null
        stock_quantity: number | null
        variants: unknown[]
    }>
    products_total: number
    usage: {
        total_transactions: number
        total_revenue: number
        transactions_this_month: number
        revenue_this_month: number
    }
}

type CacheEntry<T> = {
    value: T
    expiresAt: number
}

const DETAIL_CACHE_TTL_MS = 15000
const MAX_DETAIL_CACHE_ENTRIES = 200
const detailCache = new Map<string, CacheEntry<DetailResponseData>>()

function getCachedDetail(cacheKey: string): DetailResponseData | null {
    const now = Date.now()
    const entry = detailCache.get(cacheKey)
    if (!entry) return null
    if (entry.expiresAt <= now) {
        detailCache.delete(cacheKey)
        return null
    }
    return entry.value
}

function setCachedDetail(cacheKey: string, value: DetailResponseData): void {
    const now = Date.now()
    detailCache.set(cacheKey, { value, expiresAt: now + DETAIL_CACHE_TTL_MS })

    if (detailCache.size <= MAX_DETAIL_CACHE_ENTRIES) return

    for (const [key, entry] of detailCache) {
        if (entry.expiresAt <= now) {
            detailCache.delete(key)
        }
        if (detailCache.size <= MAX_DETAIL_CACHE_ENTRIES) {
            break
        }
    }

    if (detailCache.size <= MAX_DETAIL_CACHE_ENTRIES) return

    const oldestKey = detailCache.keys().next().value
    if (typeof oldestKey === 'string') {
        detailCache.delete(oldestKey)
    }
}

function toArray<T>(value: T[] | T | null | undefined): T[] {
    if (Array.isArray(value)) return value
    if (value == null) return []
    return [value]
}

function normalizeUserId(userId: string | null | undefined): string {
    return String(userId || '').trim()
}

function getPlanFromSubscription(subscription: UserSubscriptionRow | undefined): SubscriptionPlanRow | null {
    if (!subscription) return null
    const plans = subscription.subscription_plans
    if (Array.isArray(plans)) {
        return plans[0] || null
    }
    return plans || null
}

function getLatestActiveSubscription(subscriptions: UserSubscriptionRow[]): UserSubscriptionRow | undefined {
    return subscriptions
        .filter((sub) => sub.status === 'active')
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
}

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ userId: string }> }
) {
    try {
        const { supabaseSrv: supabase } = await assertSuperAdmin(request)

        const { userId: rawUserId } = await params
        const userId = normalizeUserId(rawUserId)

        if (!userId) {
            return NextResponse.json(
                { success: false, error: 'User ID is required' },
                { status: 400 }
            )
        }

        const cachedDetail = getCachedDetail(userId)
        if (cachedDetail) {
            return NextResponse.json({ success: true, data: cachedDetail })
        }

        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select(`
        *,
        user_subscriptions!user_subscriptions_user_id_fkey(
          id,
          status,
          is_trial,
          trial_started_at,
          trial_ends_at,
          current_period_start,
          current_period_end,
          auto_renew,
          payment_failure_count,
          created_at,
          subscription_plans(name, slug, price, billing_cycle, features)
        )
      `)
            .eq('id', userId)
            .single()

        if (profileError || !profile) {
            logger.error('Error fetching profile:', profileError)
            return NextResponse.json(
                { success: false, error: 'User not found' },
                { status: 404 }
            )
        }

        const typedProfile = profile as ProfileRow

        const subscriptions = toArray<UserSubscriptionRow>(typedProfile.user_subscriptions)
        const latestSub = getLatestActiveSubscription(subscriptions)
        const plan = getPlanFromSubscription(latestSub)

        const [{ data: bots }, { data: products, count: productsTotal }] = await Promise.all([
            supabase
                .from('bots')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false }),
            supabase
                .from('products')
                .select('*, product_variants(*)', { count: 'exact' })
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .limit(10)
        ])

        const typedBots = (bots || []) as BotRow[]
        const botIds = typedBots.map((bot) => bot.id)
        let totalTransactions = 0
        let totalRevenue = 0
        let transactionsThisMonth = 0
        let revenueThisMonth = 0

        if (botIds.length > 0) {
            const { data: orders } = await supabase
                .from('orders')
                .select('total_amount, created_at, customers!inner(bot_id)')
                .in('customers.bot_id', botIds)
                .eq('payment_status', 'paid')

            if (orders) {
                const now = new Date()
                const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
                const typedOrders = orders as OrderUsageRow[]

                typedOrders.forEach((order) => {
                    totalTransactions++
                    totalRevenue += order.total_amount || 0

                    const orderDate = new Date(order.created_at)
                    if (orderDate >= firstDayOfMonth) {
                        transactionsThisMonth++
                        revenueThisMonth += order.total_amount || 0
                    }
                })
            }
        }

        const typedProducts = (products || []) as ProductRow[]

        const response: DetailResponseData = {
            id: typedProfile.id,
            user_id: typedProfile.user_id,
            email: typedProfile.email,
            full_name: typedProfile.full_name,
            phone: typedProfile.phone,
            company_name: typedProfile.company_name,
            avatar_url: typedProfile.avatar_url,
            balance: typedProfile.balance || 0,
            total_spent: typedProfile.total_spent || 0,
            created_at: typedProfile.created_at,
            updated_at: typedProfile.updated_at,
            subscription: {
                plan_name: plan?.name || 'Free',
                plan_slug: plan?.slug || 'free',
                price: plan?.price,
                billing_cycle: plan?.billing_cycle,
                features: plan?.features,
                status: latestSub?.status || 'inactive',
                current_period_start: latestSub?.current_period_start,
                current_period_end: latestSub?.current_period_end,
                auto_renew: latestSub?.auto_renew,
                is_trial: latestSub?.is_trial || false,
                trial_started_at: latestSub?.trial_started_at,
                trial_ends_at: latestSub?.trial_ends_at,
                payment_failure_count: latestSub?.payment_failure_count || 0,
                subscription_created_at: latestSub?.created_at
            },
            bots: typedBots,
            products: typedProducts.map((p) => ({
                id: p.id,
                name: p.name,
                price: p.price,
                stock_quantity: p.stock_quantity,
                variants: p.product_variants || []
            })),
            products_total: productsTotal || 0,
            usage: {
                total_transactions: totalTransactions,
                total_revenue: totalRevenue,
                transactions_this_month: transactionsThisMonth,
                revenue_this_month: revenueThisMonth
            }
        }

        setCachedDetail(userId, response)

        return NextResponse.json({ success: true, data: response })
    } catch (error) {
        if (error instanceof SuperAdminUnauthorizedError) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized' },
                { status: 401 }
            )
        }
        logger.error('Error in user detail API:', error)
        return NextResponse.json(
            { success: false, error: 'Internal server error' },
            { status: 500 }
        )
    }
}
