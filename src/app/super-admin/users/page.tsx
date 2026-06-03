import { createServiceRoleSupabase } from '@/lib/supabase'
import { SuperAdminGuard, UserTableActions } from '@/features/super-admin'
import { ArrowUpDown, ChevronDown, ChevronUp, Circle, Clipboard, Target } from 'lucide-react'
import { withAppBasePath } from '@/lib/url-utils'

export const dynamic = 'auto'
export const revalidate = 120

type UsersFilter = {
  search?: string;
  plan?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
};

type NormalizedUsersFilter = {
  search: string;
  plan: string;
  status: string;
  from: string;
  to: string;
  page: number;
  size: number;
  sort: string;
  dir: 'asc' | 'desc';
};

type PlanOption = {
  slug: string
  name: string
}

type UserSubscriptionPlan = {
  name: string | null
  slug: string | null
  price: number | null
}

type UserSubscriptionRecord = {
  id: string
  status: string
  is_trial: boolean
  trial_started_at: string | null
  trial_ends_at: string | null
  current_period_end: string | null
  updated_at: string
  subscription_plans: UserSubscriptionPlan[] | null
}

type UserRow = {
  id: string
  user_id: string
  email: string
  full_name: string | null
  subscription_plan: string | null
  subscription_status: string | null
  subscription_expires_at: string | null
  created_at: string
  updated_at: string
  user_subscriptions: UserSubscriptionRecord[] | null
}

type UserRowWithSubscription = UserRow & {
  latestSubscription: UserSubscriptionRecord | null
}

type EnrichedUser = UserRowWithSubscription & {
  hasEverHadTrial: boolean
  revenue: number
  withdrawn: number
  pendingWithdraw: number
  availableRevenue: number
}

type UsersPageData = {
  rows: EnrichedUser[]
  total: number
  filteredTotal: number
  hasPlanOrStatusFilter: boolean
  page: number
  size: number
  filter: NormalizedUsersFilter
  planOptions: PlanOption[]
  totalRevenue: number
  totalWithdrawn: number
  totalAvailableRevenue: number
  totalPending: number
  activeUsers: number
  trialUsers: number
}

const DEFAULT_PAGE_SIZE = 10
const USERS_CACHE_TTL_MS = 60 * 1000
const ALLOWED_SORT_FIELDS = new Set(['email', 'full_name', 'created_at', 'updated_at'])

type UsersCacheEntry = {
  data: UsersPageData
  expiresAt: number
}

const usersPageCache = new Map<string, UsersCacheEntry>()
const pendingUsersPageRequests = new Map<string, Promise<UsersPageData>>()

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Status' },
  { value: 'active', label: 'Active' },
  { value: 'trial', label: 'Trial Only' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'cancelled', label: 'Cancelled' }
]

function parsePositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const normalized = Math.floor(parsed);
  return normalized > 0 ? normalized : fallback;
}

function normalizeUsersFilter(filter: UsersFilter = {}): NormalizedUsersFilter {
  const sort = typeof filter.sort === 'string' && ALLOWED_SORT_FIELDS.has(filter.sort) ? filter.sort : 'created_at';
  const dir = filter.dir === 'desc' ? 'desc' : 'asc';

  return {
    search: typeof filter.search === 'string' ? filter.search : '',
    plan: typeof filter.plan === 'string' ? filter.plan : 'all',
    status: typeof filter.status === 'string' ? filter.status : 'all',
    from: typeof filter.from === 'string' ? filter.from : '',
    to: typeof filter.to === 'string' ? filter.to : '',
    page: parsePositiveInt(filter.page, 1),
    size: parsePositiveInt(filter.size, DEFAULT_PAGE_SIZE),
    sort,
    dir
  };
}

function isPlanMatch(planSlug: string | null | undefined, selectedPlan: string): boolean {
  if (!planSlug) return false;
  if (planSlug === selectedPlan) return true;
  return planSlug.startsWith(`${selectedPlan}_`);
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (items.length === 0) return [];

  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }
  return chunks;
}

function aggregateWithdrawalRows(
  rows: Array<{ user_id?: string; amount?: number | null; status?: string | null }> = [],
  withdrawnMap?: Map<string, number>,
  pendingMap?: Map<string, number>
) {
  let totalWithdrawn = 0;
  let totalPending = 0;

  rows.forEach(row => {
    const amount = row.amount || 0;
    const userId = row.user_id;

    if (row.status === 'completed') {
      if (userId && withdrawnMap) {
        withdrawnMap.set(userId, (withdrawnMap.get(userId) || 0) + amount);
      }
      totalWithdrawn += amount;
    } else if (row.status === 'pending' || row.status === 'approved') {
      if (userId && pendingMap) {
        pendingMap.set(userId, (pendingMap.get(userId) || 0) + amount);
      }
      totalPending += amount;
    }
  });

  return { totalWithdrawn, totalPending };
}

type FinancialTotals = {
  totalRevenue: number;
  totalWithdrawn: number;
  totalPending: number;
};

async function sumPaidOrdersTotalFallback() {
  const supabase = createServiceRoleSupabase();
  const pageSize = 2000;
  let offset = 0;
  let totalRevenue = 0;

  while (true) {
    const { data, error } = await supabase.from('orders').select('total_amount').eq('payment_status', 'paid').range(offset, offset + pageSize - 1);

    if (error) {
      console.error('Error summing paid orders:', error);
      break;
    }

    if (!data || data.length === 0) {
      break;
    }

    data.forEach(order => {
      totalRevenue += order.total_amount || 0;
    });

    if (data.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return totalRevenue;
}

async function sumWithdrawalTotalsFallback(): Promise<{ totalWithdrawn: number; totalPending: number }> {
  const supabase = createServiceRoleSupabase();
  const pageSize = 2000;
  let offset = 0;
  const rows: Array<{ amount: number | null; status: string | null }> = [];

  while (true) {
    const { data, error } = await supabase.from('withdrawal_requests').select('amount, status').range(offset, offset + pageSize - 1);

    if (error) {
      console.error('Error summing withdrawals:', error);
      break;
    }

    if (!data || data.length === 0) {
      break;
    }

    rows.push(...data);

    if (data.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return aggregateWithdrawalRows(rows);
}

async function calculateFinancialTotalsFallback(): Promise<FinancialTotals> {
  const [totalRevenue, withdrawalTotals] = await Promise.all([sumPaidOrdersTotalFallback(), sumWithdrawalTotalsFallback()]);

  return {
    totalRevenue,
    totalWithdrawn: withdrawalTotals.totalWithdrawn,
    totalPending: withdrawalTotals.totalPending
  };
}

async function buildRevenueMapForAuthUsers(authUserIds: string[]) {
  if (authUserIds.length === 0) return new Map<string, number>();

  const supabase = createServiceRoleSupabase();
  const revenueMap = new Map<string, number>();

  const { data: botRows, error: botError } = await supabase.from('bots').select('id, user_id').in('user_id', authUserIds);

  if (botError || !botRows || botRows.length === 0) {
    if (botError) console.error('Error fetching bots for revenue map:', botError);
    return revenueMap;
  }

  const botToUserMap = new Map<string, string>();
  const botIds: string[] = [];
  botRows.forEach(bot => {
    botToUserMap.set(bot.id, bot.user_id);
    botIds.push(bot.id);
  });

  const { data: customerRows, error: customerError } = await supabase.from('customers').select('id, bot_id').in('bot_id', botIds);

  if (customerError || !customerRows || customerRows.length === 0) {
    if (customerError) console.error('Error fetching customers for revenue map:', customerError);
    return revenueMap;
  }

  const customerToBotMap = new Map<string, string>();
  const customerIds: string[] = [];
  customerRows.forEach(customer => {
    customerToBotMap.set(customer.id, customer.bot_id);
    customerIds.push(customer.id);
  });

  const customerChunks = chunkArray(customerIds, 200);

  for (const chunk of customerChunks) {
    const { data: orderRows, error: orderError } = await supabase.from('orders').select('customer_id, total_amount').eq('payment_status', 'paid').in('customer_id', chunk);

    if (orderError || !orderRows) {
      if (orderError) console.error('Error fetching orders for revenue map:', orderError);
      continue;
    }

    orderRows.forEach(order => {
      const botId = customerToBotMap.get(order.customer_id);
      if (!botId) return;

      const authUserId = botToUserMap.get(botId);
      if (!authUserId) return;

      revenueMap.set(authUserId, (revenueMap.get(authUserId) || 0) + (order.total_amount || 0));
    });
  }

  return revenueMap;
}

function createUsersCacheKey(filter: NormalizedUsersFilter) {
  return JSON.stringify(filter)
}

async function getData(filter: UsersFilter = {}): Promise<UsersPageData> {
  const normalizedFilter = normalizeUsersFilter(filter);
  const cacheKey = createUsersCacheKey(normalizedFilter)
  const now = Date.now()

  const cached = usersPageCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.data
  }

  const pendingRequest = pendingUsersPageRequests.get(cacheKey)
  if (pendingRequest) {
    return pendingRequest
  }

  const request = (async (): Promise<UsersPageData> => {
  const supabase = createServiceRoleSupabase();

  const { data: activePlans } = await supabase
    .from('subscription_plans')
    .select('slug, name')
    .eq('is_active', true)
    .order('price', { ascending: true });

  const planOptions: PlanOption[] =
    activePlans?.map(plan => ({
      slug: plan.slug,
      name: plan.name
    })) || [];

  const financialTotalsPromise = calculateFinancialTotalsFallback();

  let query = supabase.from('profiles').select(
    `
    id,
    user_id,
    email,
    full_name,
    subscription_plan,
    subscription_status,
    subscription_expires_at,
    created_at,
    updated_at,
    user_subscriptions!user_subscriptions_user_id_fkey(
      id,
      status,
      is_trial,
      trial_started_at,
      trial_ends_at,
      current_period_end,
      updated_at,
      subscription_plans(
        name,
        slug,
        price
      )
    )
  `,
    { count: 'exact' }
  );

  if (normalizedFilter.search.trim()) {
    const searchTerm = normalizedFilter.search.trim();
    query = query.or(`email.ilike.%${searchTerm}%,full_name.ilike.%${searchTerm}%`);
  }

  if (normalizedFilter.from) query = query.gte('created_at', normalizedFilter.from);
  if (normalizedFilter.to) query = query.lte('created_at', normalizedFilter.to);

  const size = normalizedFilter.size;
  const page = normalizedFilter.page;
  const fromIdx = (page - 1) * size;
  const toIdx = fromIdx + size - 1;

  query = query.order(normalizedFilter.sort, { ascending: normalizedFilter.dir === 'asc' });

  const hasPlanOrStatusFilter =
    (normalizedFilter.plan !== 'all') || (normalizedFilter.status !== 'all');

  const { data, count, error } = hasPlanOrStatusFilter
    ? await query
    : await query.range(fromIdx, toIdx);

  if (error) {
    console.error('Error fetching users:', error);
    return {
      rows: [],
      total: 0,
      filteredTotal: 0,
      hasPlanOrStatusFilter,
      page,
      size,
      filter: normalizedFilter,
      planOptions,
      totalRevenue: 0,
      totalWithdrawn: 0,
      totalPending: 0,
      totalAvailableRevenue: 0,
      activeUsers: 0,
      trialUsers: 0
    };
  }

  const sourceRows = (data ?? []) as unknown as UserRow[]
  let processedData: UserRowWithSubscription[] = sourceRows.map(user => {
    const subscriptions = (user.user_subscriptions || [])
      .filter(sub => sub.status === 'active')
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())

    return {
      ...user,
      latestSubscription: subscriptions[0] || null
    }
  })

  if (normalizedFilter.plan !== 'all') {
    processedData = processedData.filter(user => {
      const planSlug = user.latestSubscription?.subscription_plans?.[0]?.slug
      return isPlanMatch(planSlug, normalizedFilter.plan);
    });
  }

  if (normalizedFilter.status !== 'all') {
    if (normalizedFilter.status === 'trial') {
      processedData = processedData.filter(user => user.latestSubscription?.is_trial && user.latestSubscription?.status === 'active');
    } else {
      processedData = processedData.filter(user => user.latestSubscription?.status === normalizedFilter.status);
    }
  }

  const filteredTotal = processedData.length;
  
  if (hasPlanOrStatusFilter) {
    processedData = processedData.slice(fromIdx, toIdx + 1);
  }

  const profileIds = processedData.map(user => user.id);
  const authUserIds = [...new Set(processedData.map(user => user.user_id).filter(Boolean))];

  const [revenueMap, userWithdrawalsResult, trialSubsResult, financialTotals] = await Promise.all([
    buildRevenueMapForAuthUsers(authUserIds),
    authUserIds.length > 0
      ? supabase.from('withdrawal_requests').select('user_id, amount, status').in('user_id', authUserIds)
      : Promise.resolve({ data: [] as Array<{ user_id: string; amount: number | null; status: string | null }>, error: null }),
    profileIds.length > 0
      ? supabase.from('user_subscriptions').select('user_id').eq('is_trial', true).in('user_id', profileIds)
      : Promise.resolve({ data: [] as Array<{ user_id: string }>, error: null }),
    financialTotalsPromise
  ]);

  const withdrawnMap = new Map<string, number>();
  const pendingMap = new Map<string, number>();
  if (userWithdrawalsResult.error) {
    console.error('Error fetching user withdrawals:', userWithdrawalsResult.error);
  }
  aggregateWithdrawalRows(userWithdrawalsResult.data || [], withdrawnMap, pendingMap);

  const trialHistoryMap = new Map<string, boolean>();
  if (trialSubsResult.error) {
    console.error('Error fetching trial history:', trialSubsResult.error);
  }
  (trialSubsResult.data || []).forEach(sub => {
    trialHistoryMap.set(sub.user_id, true);
  });

  const totalRevenue = financialTotals.totalRevenue;
  const totalWithdrawn = financialTotals.totalWithdrawn;
  const totalPending = financialTotals.totalPending;
  const totalAvailableRevenue = totalRevenue - totalWithdrawn - totalPending;

  const enrichedData: EnrichedUser[] = processedData.map(user => ({
    ...user,
    hasEverHadTrial: trialHistoryMap.has(user.id),
    revenue: revenueMap.get(user.user_id) || 0,
    withdrawn: withdrawnMap.get(user.user_id) || 0,
    pendingWithdraw: pendingMap.get(user.user_id) || 0,
    availableRevenue: (revenueMap.get(user.user_id) || 0) - (withdrawnMap.get(user.user_id) || 0) - (pendingMap.get(user.user_id) || 0)
  }));

  const activeUsers = enrichedData.filter(u => u.latestSubscription?.status === 'active').length;
  const trialUsers = enrichedData.filter(u => u.latestSubscription?.is_trial && u.latestSubscription?.status === 'active').length;

    const resolvedData: UsersPageData = {
    rows: enrichedData,
    total: count || 0,
    filteredTotal,
    hasPlanOrStatusFilter,
    page,
    size,
    filter: normalizedFilter,
    planOptions,
    totalRevenue,
    totalWithdrawn,
    totalAvailableRevenue,
    totalPending,
    activeUsers,
    trialUsers
    }

    usersPageCache.set(cacheKey, {
      data: resolvedData,
      expiresAt: Date.now() + USERS_CACHE_TTL_MS,
    })

    return resolvedData
  })()

  pendingUsersPageRequests.set(cacheKey, request)

  try {
    return await request
  } finally {
    pendingUsersPageRequests.delete(cacheKey)
  }
}

async function UsersPageContent({ searchParams }: { searchParams: Promise<UsersFilter> }) {
  const resolvedSearchParams = await searchParams;
  const normalizedSearchParams = normalizeUsersFilter(resolvedSearchParams);
  const { rows: users, total, filteredTotal, hasPlanOrStatusFilter, page, size, totalRevenue, totalWithdrawn, totalAvailableRevenue, totalPending, trialUsers, planOptions } = await getData(normalizedSearchParams);

  const getSortIndicator = (field: string) => {
    if (normalizedSearchParams.sort !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />;
    }

    if (normalizedSearchParams.dir === 'asc') {
      return <ChevronUp className="w-3.5 h-3.5 text-blue-400" />;
    }

    return <ChevronDown className="w-3.5 h-3.5 text-blue-400" />;
  };

  const q = (name: string, val: string) => {
    const sp = new URLSearchParams();
    if (normalizedSearchParams.search) sp.set('search', normalizedSearchParams.search);
    if (normalizedSearchParams.plan && normalizedSearchParams.plan !== 'all') sp.set('plan', normalizedSearchParams.plan);
    if (normalizedSearchParams.status && normalizedSearchParams.status !== 'all') sp.set('status', normalizedSearchParams.status);
    if (normalizedSearchParams.from) sp.set('from', normalizedSearchParams.from);
    if (normalizedSearchParams.to) sp.set('to', normalizedSearchParams.to);
    if (normalizedSearchParams.sort && normalizedSearchParams.sort !== 'created_at') sp.set('sort', normalizedSearchParams.sort);
    if (normalizedSearchParams.dir && normalizedSearchParams.dir !== 'asc') sp.set('dir', normalizedSearchParams.dir);
    sp.set('page', String(normalizedSearchParams.page));
    sp.set('size', String(normalizedSearchParams.size));

    if (val) sp.set(name, String(val));
    else sp.delete(name);
    if (name === 'size' || name === 'search' || name === 'plan' || name === 'status' || name === 'from' || name === 'to') {
      sp.set('page', '1');
    }

    if (name === 'sort') {
      const nextDir = normalizedSearchParams.sort === val && normalizedSearchParams.dir === 'asc' ? 'desc' : 'asc';
      sp.set('dir', nextDir);
    }

    return `?${sp.toString()}`;
  };
  const paginationTotal = hasPlanOrStatusFilter ? filteredTotal : total;
  const pages = Math.max(1, Math.ceil(paginationTotal / (size ?? 10)));
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1 sm:mb-2">User Management</h1>
          <p className="text-slate-400 text-sm sm:text-base">Manage user accounts and subscriptions</p>
        </div>
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
          <a href={withAppBasePath('/api/super-admin/export/users')} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 transition-colors flex items-center space-x-2 w-fit">
            <span className="hidden sm:inline">Export CSV</span>
            <span className="sm:hidden">Export CSV</span>
          </a>
        </div>
      </div>

      
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-blue-500/20 border border-blue-500/30 rounded-lg shrink-0">
              <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <div>
              <h3 className="text-white/90 font-medium text-sm">Total Users</h3>
              <p className="text-white/50 text-xs">All registered</p>
            </div>
          </div>
          <div className="text-2xl font-bold text-white">{total}</div>
        </div>

        
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-green-500/20 border border-green-500/30 rounded-lg shrink-0">
              <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h3 className="text-white/90 font-medium text-sm">Total Revenue</h3>
              <p className="text-white/50 text-xs">From all orders</p>
            </div>
          </div>
          <div className="text-xl xl:text-2xl font-bold text-white">{formatCurrency(totalRevenue)}</div>
        </div>

        
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-emerald-500/20 border border-emerald-500/30 rounded-lg shrink-0">
              <svg className="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h3 className="text-white/90 font-medium text-sm">Withdrawn</h3>
              <p className="text-white/50 text-xs">Paid out</p>
            </div>
          </div>
          <div className="text-xl xl:text-2xl font-bold text-white">{formatCurrency(totalWithdrawn || 0)}</div>
        </div>

        
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-cyan-500/20 border border-cyan-500/30 rounded-lg shrink-0">
              <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <div>
              <h3 className="text-white/90 font-medium text-sm">Available</h3>
              <p className="text-white/50 text-xs">Ready to withdraw</p>
            </div>
          </div>
          <div className="text-xl xl:text-2xl font-bold text-white">{formatCurrency(Math.max(totalAvailableRevenue || 0, 0))}</div>
        </div>

        
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-amber-500/20 border border-amber-500/30 rounded-lg shrink-0">
              <svg className="w-5 h-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h3 className="text-white/90 font-medium text-sm">Pending</h3>
              <p className="text-white/50 text-xs">Processing</p>
            </div>
          </div>
          <div className="text-xl xl:text-2xl font-bold text-amber-400">{formatCurrency(totalPending || 0)}</div>
        </div>

        
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-orange-500/20 border border-orange-500/30 rounded-lg shrink-0">
              <svg className="w-5 h-5 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
                />
              </svg>
            </div>
            <div>
              <h3 className="text-white/90 font-medium text-sm">Trial Users</h3>
              <p className="text-white/50 text-xs">Active trials</p>
            </div>
          </div>
          <div className="text-2xl font-bold text-orange-400">{trialUsers}</div>
        </div>
      </div>

      
      <div className="rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-white flex items-center gap-2">
            <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            Filter Users
          </h3>
          <a href={withAppBasePath('/super-admin/users')} className="text-xs text-slate-400 hover:text-white transition-colors flex items-center gap-1">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Reset All
          </a>
        </div>
        <form method="GET" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-4 items-end">
          
          <div className="flex flex-col space-y-1.5 xl:col-span-2">
            <label className="text-xs text-slate-400 font-medium" htmlFor="searchInput">
              Search
            </label>
            <div className="relative">
              <svg className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input id="searchInput" name="search" type="text" placeholder="Email or name..." defaultValue={normalizedSearchParams.search} className="w-full rounded-lg bg-slate-900/70 border border-slate-600/50 pl-9 pr-3 py-2.5 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors placeholder:text-slate-500" />
            </div>
          </div>

          <div className="flex flex-col space-y-1.5">
            <label className="text-xs text-slate-400 font-medium" htmlFor="planSel">
              Plan
            </label>
            <select id="planSel" name="plan" defaultValue={normalizedSearchParams.plan} className="rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2.5 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors">
              <option value="all">All Plans</option>
              {planOptions.map(plan => (
                <option key={plan.slug} value={plan.slug}>
                  {plan.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col space-y-1.5">
            <label className="text-xs text-slate-400 font-medium" htmlFor="statusSel">
              Status
            </label>
            <select id="statusSel" name="status" defaultValue={normalizedSearchParams.status} className="rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2.5 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors">
              {STATUS_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col space-y-1.5">
            <label className="text-xs text-slate-400 font-medium" htmlFor="fromDate">
              From
            </label>
            <input id="fromDate" name="from" type="date" defaultValue={normalizedSearchParams.from} className="rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2.5 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors" />
          </div>

          <div className="flex flex-col space-y-1.5">
            <label className="text-xs text-slate-400 font-medium" htmlFor="toDate">
              To
            </label>
            <input id="toDate" name="to" type="date" defaultValue={normalizedSearchParams.to} className="rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2.5 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors" />
          </div>

          <div className="flex flex-col justify-end">
            <button type="submit" className="w-full px-4 py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 text-white text-sm font-medium transition-all shadow-lg shadow-blue-500/20 flex items-center justify-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span>Search</span>
            </button>
          </div>
        </form>
      </div>

      
      <div className="rounded-2xl bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-700/50">
          <h3 className="text-base sm:text-lg font-semibold text-white">User List</h3>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">Manage user accounts and their subscription details</p>
        </div>

        <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
          <table className="w-full text-xs sm:text-sm text-white min-w-[800px]">
            <thead className="bg-slate-900/50">
              <tr className="text-slate-300">
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">
                  <a href={q('sort', 'email')} className="hover:text-white transition-colors flex items-center space-x-1">
                    <span>Email</span>
                    {getSortIndicator('email')}
                  </a>
                </th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden sm:table-cell">
                  <a href={q('sort', 'full_name')} className="hover:text-white transition-colors flex items-center space-x-1">
                    <span>Name</span>
                    {getSortIndicator('full_name')}
                  </a>
                </th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Plan</th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Revenue / Available</th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Status</th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden md:table-cell">Trial</th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden lg:table-cell">Expires</th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden lg:table-cell">
                  <a href={q('sort', 'created_at')} className="hover:text-white transition-colors flex items-center space-x-1">
                    <span>Registered</span>
                    {getSortIndicator('created_at')}
                  </a>
                </th>
                <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {users.map(u => {
                const subscription = u.latestSubscription;
                const plan = subscription?.subscription_plans?.[0] ?? null;
                const isTrialActive = subscription?.is_trial && subscription?.status === 'active';
                const trialEndsAt = subscription?.trial_ends_at ? new Date(subscription.trial_ends_at) : null;
                const currentPeriodEnd = subscription?.current_period_end ? new Date(subscription.current_period_end) : null;
                const hasEverHadTrial = u.hasEverHadTrial;

                return (
                  <tr key={u.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-4 px-6">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white text-sm font-medium">{u.email.charAt(0).toUpperCase()}</div>
                        <div>
                          <div className="text-white font-medium">{u.email}</div>
                          <div className="text-xs text-slate-400">User ID: {u.id.slice(0, 8)}...</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-6 hidden sm:table-cell">
                      <div className="text-white font-medium">{u.full_name || '-'}</div>
                    </td>
                    <td className="py-4 px-6 hidden md:table-cell">
                      <div className="text-white font-medium">
                        {formatCurrency(u.revenue || 0)} / {formatCurrency(Math.max(u.availableRevenue || 0, 0))}
                      </div>
                      <div className="text-xs text-emerald-400">Withdrawn: {formatCurrency(u.withdrawn || 0)}</div>
                      {(u.pendingWithdraw || 0) > 0 && <div className="text-xs text-amber-400">Pending: {formatCurrency(u.pendingWithdraw || 0)}</div>}
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex items-center">
                        <span className={`px-3 py-1 rounded-full text-xs font-medium border flex items-center space-x-1 ${subscription?.status === 'active' ? 'bg-green-500/20 text-green-400 border-green-500/30' : subscription?.status === 'cancelled' ? 'bg-red-500/20 text-red-400 border-red-500/30' : subscription?.status === 'suspended' ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30' : 'bg-slate-500/20 text-slate-400 border-slate-500/30'}`}>
                          {subscription?.status === 'active' && <Circle className="w-3 h-3 fill-green-500 text-green-500" />}
                          {subscription?.status === 'cancelled' && <Circle className="w-3 h-3 fill-red-500 text-red-500" />}
                          {subscription?.status === 'suspended' && <Circle className="w-3 h-3 fill-yellow-500 text-yellow-500" />}
                          {!subscription?.status && <Circle className="w-3 h-3 fill-gray-400 text-gray-400" />}
                          <span className="capitalize">{subscription?.status || 'No Subscription'}</span>
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-6 hidden md:table-cell">
                      {isTrialActive ? (
                        <div className="flex items-center space-x-2">
                          <span className="text-green-400 text-sm font-medium">{trialEndsAt ? Math.max(0, Math.ceil((trialEndsAt.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))) : 0} days left</span>
                          <span className="text-xs text-slate-400"></span>
                        </div>
                      ) : hasEverHadTrial ? (
                        <div className="flex items-center space-x-2">
                          <span className="text-slate-400 text-xs">Had trial before</span>
                          <Clipboard className="w-3 h-3 text-slate-400" />
                        </div>
                      ) : (
                        <div className="flex items-center space-x-2">
                          <span className="text-blue-400 text-xs">Eligible for trial</span>
                          <Target className="w-3 h-3 text-blue-400" />
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-6 hidden lg:table-cell">
                      <div className="text-slate-300 text-sm">
                        {currentPeriodEnd ? (
                          <div>
                            <div>{currentPeriodEnd.toLocaleDateString('id-ID')}</div>
                            <div className="text-xs text-slate-400">{Math.ceil((currentPeriodEnd.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))} days left</div>
                          </div>
                        ) : (
                          '-'
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-6 hidden lg:table-cell">
                      <div className="text-slate-300 text-sm">
                        <div>{new Date(u.created_at).toLocaleDateString('id-ID')}</div>
                        <div className="text-xs text-slate-400">
                          {Math.floor((new Date().getTime() - new Date(u.created_at).getTime()) / (1000 * 60 * 60 * 24))} days ago
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-6">
                      <UserTableActions userId={u.id} authUserId={u.user_id} trialUserId={u.user_id} userEmail={u.email} fullName={u.full_name} subscriptionStatus={subscription?.status || 'inactive'} currentPlan={plan?.slug || u.subscription_plan || 'free'} availablePlans={planOptions} isTrialActive={isTrialActive} trialEndsAt={subscription?.trial_ends_at || null} hasEverHadTrial={hasEverHadTrial} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          
          {paginationTotal > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 border-t border-slate-600/50">
              <div className="text-sm text-white/70 text-center sm:text-left">
                Menampilkan {((page || 1) - 1) * (size || 10) + 1}-{Math.min((page || 1) * (size || 10), paginationTotal)} dari {paginationTotal} users
              </div>

              <div className="flex items-center justify-center gap-2">
                
                <a href={page <= 1 ? '#' : q('page', String(Math.max(1, (page || 1) - 1)))} className={`p-2 rounded-lg bg-slate-700 hover:bg-slate-600 transition-colors text-white ${page <= 1 ? 'opacity-50 cursor-not-allowed' : ''}`} title="Halaman sebelumnya">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </a>

                
                <div className="flex items-center gap-1">
                  {(() => {
                    const maxVisiblePages = 5;
                    const currentPage = page || 1;
                    const totalPages = pages;
                    const startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
                    const endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
                    const adjustedStartPage = Math.max(1, endPage - maxVisiblePages + 1);

                    const pageList: (number | string)[] = [];
                    if (adjustedStartPage > 1) {
                      pageList.push(1);
                      if (adjustedStartPage > 2) {
                        pageList.push('...');
                      }
                    }
                    for (let i = adjustedStartPage; i <= endPage; i++) {
                      pageList.push(i);
                    }
                    if (endPage < totalPages) {
                      if (endPage < totalPages - 1) {
                        pageList.push('...');
                      }
                      pageList.push(totalPages);
                    }

                    return pageList.map((p, idx) =>
                      p === '...' ? (
                        <span key={`ellipsis-${idx}`} className="px-2 text-gray-400">
                          ...
                        </span>
                      ) : (
                        <a key={p} href={q('page', String(p))} className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${currentPage === p ? 'bg-blue-600 text-white' : 'bg-slate-700 text-gray-200 hover:bg-slate-600'}`}>
                          {p}
                        </a>
                      )
                    );
                  })()}
                </div>

                
                <a href={page >= pages ? '#' : q('page', String(Math.min(pages, (page || 1) + 1)))} className={`p-2 rounded-lg bg-slate-700 hover:bg-slate-600 transition-colors text-white ${page >= pages ? 'opacity-50 cursor-not-allowed' : ''}`} title="Halaman berikutnya">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </a>

                
                <div className="flex items-center gap-1 ml-4 pl-4 border-l border-slate-600/50">
                  {[10, 25, 50, 100].map(s => (
                    <a key={s} href={q('size', String(s))} className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${(size || 10) === s ? 'bg-blue-600 text-white' : 'bg-slate-700 text-gray-200 hover:bg-slate-600'}`}>
                      {s}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<UsersFilter> }) {
  return (
    <SuperAdminGuard>
      <UsersPageContent searchParams={searchParams} />
    </SuperAdminGuard>
  );
}
