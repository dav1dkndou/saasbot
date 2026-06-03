import { SuperAdminGuard } from '@/features/super-admin'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { SubscriptionPlansManager, UserSubscriptionsManager } from '@/features/super-admin'
import type { SubscriptionPlan } from '@/features/super-admin'

const SUBSCRIPTIONS_CACHE_TTL_MS = 60 * 1000

type SubscriptionsPageData = {
  plans: SubscriptionPlan[]
  users: SubscriptionUser[]
}

type SubscriptionUser = {
  id: string
  email: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
  created_at: string
}

type SubscriptionsCacheEntry = {
  data: SubscriptionsPageData
  expiresAt: number
}

const subscriptionsCache = new Map<string, SubscriptionsCacheEntry>()
const pendingSubscriptionsRequests = new Map<string, Promise<SubscriptionsPageData>>()

export const dynamic = 'auto'
export const revalidate = 120

async function getData(): Promise<SubscriptionsPageData> {
  const cacheKey = 'super-admin-subscriptions-default'
  const now = Date.now()

  const cached = subscriptionsCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.data
  }

  const pending = pendingSubscriptionsRequests.get(cacheKey)
  if (pending) {
    return pending
  }

  const request = (async (): Promise<SubscriptionsPageData> => {
    const supabase = createServiceRoleSupabase()
    const [{ data: plans }, { data: profiles }] = await Promise.all([
      supabase.from('subscription_plans').select('*').order('sort_order', { ascending: true }).order('price', { ascending: true }),
      supabase.from('profiles').select('id,email,subscription_plan,subscription_status,subscription_expires_at,created_at').order('created_at', { ascending: false })
    ])

    const resolved: SubscriptionsPageData = {
      plans: (plans ?? []) as SubscriptionPlan[],
      users: (profiles ?? []) as SubscriptionUser[]
    }
    subscriptionsCache.set(cacheKey, {
      data: resolved,
      expiresAt: Date.now() + SUBSCRIPTIONS_CACHE_TTL_MS,
    })

    return resolved
  })()

  pendingSubscriptionsRequests.set(cacheKey, request)

  try {
    return await request
  } finally {
    pendingSubscriptionsRequests.delete(cacheKey)
  }
}

export default async function SubscriptionsPage() {
  const { plans, users } = await getData()
  return (
    <SuperAdminGuard>
      <div className="space-y-6 sm:space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-0">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1 sm:mb-2">Subscription Management</h1>
            <p className="text-slate-400 text-sm sm:text-base">Manage subscription plans and user subscriptions</p>
          </div>
          <div className="px-3 py-1 bg-purple-500/20 text-purple-400 rounded-full text-sm font-medium border border-purple-500/30">
            {plans.length} Plans
          </div>
        </div>

        <SubscriptionPlansManager initialPlans={plans} />

        <UserSubscriptionsManager initialUsers={users} />
      </div>
    </SuperAdminGuard>
  )
}

