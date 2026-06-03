'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingCart,
  Users,
  Activity,
  Filter,
  Download,
  Clock,
  Loader2,
  RefreshCw,
  HelpCircle,
  type LucideIcon,
} from 'lucide-react';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import { createClientComponentSupabase } from '@/lib/supabase';
import { useRealTimeActivity, getActivityTypeColors } from '@/hooks/useRealTimeActivity';
import { ResponsiveModal } from '@/components/ResponsiveModal';
import styles from './analytics.module.css';

type TimeframeKey = '24h' | '7d' | '30d' | '90d';
type SelectedMetric = 'revenue' | 'orders' | 'customers';
type TrendDirection = 'up' | 'down' | 'stable';

interface AnalyticsData {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  averageOrderValue: number;
  revenueGrowth: number;
  ordersGrowth: number;
  customersGrowth: number;
}

interface DailyData {
  date: string;
  revenue: number;
  orders: number;
  customers: number;
}

interface TopProduct {
  id: string;
  name: string;
  sales: number;
  revenue: number;
  trend: TrendDirection;
}

interface BotPerformance {
  id: string;
  name: string;
  totalChats: number;
  activeUsers: number;
  responseRate: number;
}

type AnalyticsSnapshot = {
  analyticsData: AnalyticsData;
  dailyData: DailyData[];
  topProducts: TopProduct[];
  botPerformance: BotPerformance[];
  fetchedAt: number;
};

type BotPerformanceSnapshot = {
  data: BotPerformance[];
  fetchedAt: number;
};

type UserIdSnapshot = {
  value: string | null;
  fetchedAt: number;
};

type TimeframeConfig = {
  days: number;
  label: string;
};

type MetricConfig = {
  key: SelectedMetric;
  label: string;
};

type MetricCardConfig = {
  key: 'revenue' | 'orders' | 'customers';
  title: string;
  value: string;
  growth: number;
  icon: LucideIcon;
  iconBoxClassName: string;
  iconClassName: string;
  growthPositiveClassName: string;
  subLabel: string;
};

type CustomerInsightItem = {
  metric: string;
  value: string;
  change: string;
  trend: 'up' | 'down';
};

type StoreRow = {
  id: string;
};

type ProductRefRow = {
  name: string | null;
};

type ProductRelationRow = ProductRefRow | ProductRefRow[] | null;

type OrderItemRow = {
  product_id: string | null;
  product_name: string | null;
  quantity: number | null;
  total: number | string | null;
  products: ProductRelationRow;
};

type OrderRow = {
  id: string;
  total_amount: number | string | null;
  telegram_user_id: string | number | null;
  created_at: string;
  order_items: OrderItemRow[] | null;
};

type PreviousOrderRow = {
  id: string;
  total_amount: number | string | null;
  telegram_user_id: string | number | null;
  created_at: string;
};

type BotRow = {
  id: string;
  name: string;
  status: string;
};

type CustomerRow = {
  id: string;
  telegram_id: string | null;
  last_interaction: string | null;
};

const TIMEFRAME_CONFIG: Record<TimeframeKey, TimeframeConfig> = {
  '24h': { days: 1, label: '24 Jam Terakhir' },
  '7d': { days: 7, label: '7 Hari Terakhir' },
  '30d': { days: 30, label: '30 Hari Terakhir' },
  '90d': { days: 90, label: '90 Hari Terakhir' },
};

const METRIC_OPTIONS: MetricConfig[] = [
  { key: 'revenue', label: 'Revenue' },
  { key: 'orders', label: 'Orders' },
  { key: 'customers', label: 'Customers' },
];

const INITIAL_ANALYTICS_DATA: AnalyticsData = {
  totalRevenue: 0,
  totalOrders: 0,
  totalCustomers: 0,
  averageOrderValue: 0,
  revenueGrowth: 0,
  ordersGrowth: 0,
  customersGrowth: 0,
};

const ANALYTICS_CACHE_TTL_MS = 90_000;
const BOT_PERFORMANCE_CACHE_TTL_MS = 120_000;
const USER_ID_CACHE_TTL_MS = 90_000;

const analyticsDataCache = new Map<string, AnalyticsSnapshot>();
const botPerformanceCache = new Map<string, BotPerformanceSnapshot>();

let analyticsUserIdCache: UserIdSnapshot | null = null;
let analyticsUserIdPendingPromise: Promise<string | null> | null = null;

const toNumber = (value: number | string | null | undefined) => Number(value || 0);

const normalizeCustomerId = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) {
    return '';
  }

  return String(value).trim();
};

const toISODateKey = (value: string | Date) => {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
};

const calculateGrowth = (currentValue: number, previousValue: number) => {
  if (previousValue <= 0) {
    return 0;
  }

  return ((currentValue - previousValue) / previousValue) * 100;
};

const formatSignedPercentage = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;

const buildAnalyticsCacheKey = (userId: string, timeframe: TimeframeKey) => `${userId}:${timeframe}`;

const isFresh = (fetchedAt: number, ttlMs: number) => Date.now() - fetchedAt < ttlMs;

const getCachedUserId = async (supabase: ReturnType<typeof createClientComponentSupabase>): Promise<string | null> => {
  if (analyticsUserIdCache && isFresh(analyticsUserIdCache.fetchedAt, USER_ID_CACHE_TTL_MS)) {
    return analyticsUserIdCache.value;
  }

  if (!analyticsUserIdPendingPromise) {
    analyticsUserIdPendingPromise = supabase.auth
      .getSession()
      .then(({ data: { session }, error }) => {
        if (error) {
          throw new Error(`Authentication error: ${error.message}`);
        }

        const userId = session?.user?.id || null;
        analyticsUserIdCache = {
          value: userId,
          fetchedAt: Date.now(),
        };

        return userId;
      })
      .finally(() => {
        analyticsUserIdPendingPromise = null;
      });
  }

  return analyticsUserIdPendingPromise;
};

const processDailyData = (orders: OrderRow[], days: number): DailyData[] => {
  const dailyMap = new Map<string, { revenue: number; orders: number; customers: Set<string> }>();

  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date();
    date.setDate(date.getDate() - offset);
    const dateKey = toISODateKey(date);
    dailyMap.set(dateKey, { revenue: 0, orders: 0, customers: new Set() });
  }

  orders.forEach((order) => {
    const orderDate = toISODateKey(order.created_at);
    const existing = dailyMap.get(orderDate);

    if (!existing) {
      return;
    }

    existing.revenue += toNumber(order.total_amount);
    existing.orders += 1;

    const customerId = normalizeCustomerId(order.telegram_user_id);
    if (customerId) {
      existing.customers.add(customerId);
    }
  });

  return Array.from(dailyMap.entries()).map(([date, value]) => ({
    date,
    revenue: value.revenue,
    orders: value.orders,
    customers: value.customers.size,
  }));
};

const processTopProducts = (orders: OrderRow[]): TopProduct[] => {
  const productMap = new Map<string, { name: string; sales: number; revenue: number }>();

  orders.forEach((order) => {
    order.order_items?.forEach((item) => {
      const productId = item.product_id || 'unknown-product';
      const relationName = Array.isArray(item.products)
        ? item.products[0]?.name
        : item.products?.name;
      const productName = relationName || item.product_name || 'Unknown Product';
      const quantity = item.quantity || 1;
      const revenue = toNumber(item.total);
      const existing = productMap.get(productId);

      if (existing) {
        existing.sales += quantity;
        existing.revenue += revenue;
        return;
      }

      productMap.set(productId, {
        name: productName,
        sales: quantity,
        revenue,
      });
    });
  });

  return Array.from(productMap.entries())
    .map(([id, value]) => ({
      id,
      name: value.name,
      sales: value.sales,
      revenue: value.revenue,
      trend: 'up' as const,
    }))
    .sort((first, second) => second.revenue - first.revenue)
    .slice(0, 5);
};

const getMetricValue = (entry: DailyData, metric: SelectedMetric) => {
  if (metric === 'revenue') {
    return entry.revenue;
  }

  if (metric === 'orders') {
    return entry.orders;
  }

  return entry.customers;
};

const getMetricValueLabel = (value: number, metric: SelectedMetric) => {
  if (metric === 'revenue') {
    return formatCurrency(value);
  }

  if (metric === 'orders') {
    return `${value} orders`;
  }

  return `${value} customers`;
};

export default function AnalyticsPage() {
  const supabase = useMemo(() => createClientComponentSupabase(), []);
  const [timeframe, setTimeframe] = useState<TimeframeKey>('7d');
  const [selectedMetric, setSelectedMetric] = useState<SelectedMetric>('revenue');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData>(INITIAL_ANALYTICS_DATA);
  const [dailyData, setDailyData] = useState<DailyData[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [botPerformance, setBotPerformance] = useState<BotPerformance[]>([]);

  const {
    activities: realTimeActivities,
    loading: activitiesLoading,
    error: activitiesError,
    refetch: refetchActivities,
  } = useRealTimeActivity(8);

  const fetchBotPerformance = useCallback(
    async (userId: string): Promise<BotPerformance[]> => {
      try {
        const cachedSnapshot = botPerformanceCache.get(userId);
        if (cachedSnapshot && isFresh(cachedSnapshot.fetchedAt, BOT_PERFORMANCE_CACHE_TTL_MS)) {
          return cachedSnapshot.data;
        }

        const { data: botsData, error: botsError } = await supabase
          .from('bots')
          .select('id, name, status')
          .eq('user_id', userId);

        if (botsError) {
          throw botsError;
        }

        const bots = (botsData || []) as BotRow[];

        if (bots.length === 0) {
          botPerformanceCache.set(userId, {
            data: [],
            fetchedAt: Date.now(),
          });
          return [];
        }

        const { data: ordersData } = await supabase
          .from('orders')
          .select('id, stores!inner(user_id)')
          .eq('stores.user_id', userId);

        const baseTotalChats = ordersData?.length || 0;
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const performance = await Promise.all(
          bots.map(async (bot) => {
            const { data: customersData } = await supabase
              .from('customers')
              .select('id, telegram_id, last_interaction')
              .eq('bot_id', bot.id);

            const customers = (customersData || []) as CustomerRow[];
            const activeUsers = customers.filter(
              (customer) => customer.last_interaction && new Date(customer.last_interaction) >= sevenDaysAgo,
            ).length;
            const totalChats = baseTotalChats + customers.length;
            const responseRate = bot.status === 'active'
              ? activeUsers > 0
                ? Math.min(95 + (activeUsers / Math.max(totalChats, 1)) * 5, 100)
                : 95
              : 0;

            return {
              id: bot.id,
              name: bot.name,
              totalChats,
              activeUsers,
              responseRate: Math.round(responseRate * 10) / 10,
            };
          }),
        );

        botPerformanceCache.set(userId, {
          data: performance,
          fetchedAt: Date.now(),
        });
        return performance;
      } catch {
        return [];
      }
    },
    [supabase],
  );

  const fetchAnalyticsData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const userId = await getCachedUserId(supabase);

      if (!userId) {
        throw new Error('User tidak terautentikasi - silakan login ulang');
      }

      const cacheKey = buildAnalyticsCacheKey(userId, timeframe);
      const cachedSnapshot = analyticsDataCache.get(cacheKey);

      if (cachedSnapshot && isFresh(cachedSnapshot.fetchedAt, ANALYTICS_CACHE_TTL_MS)) {
        setAnalyticsData(cachedSnapshot.analyticsData);
        setDailyData(cachedSnapshot.dailyData);
        setTopProducts(cachedSnapshot.topProducts);
        setBotPerformance(cachedSnapshot.botPerformance);
        void refetchActivities();
        return;
      }

      const daysWindow = TIMEFRAME_CONFIG[timeframe].days;
      const now = new Date();
      const currentStartDate = new Date(now.getTime() - daysWindow * 24 * 60 * 60 * 1000);
      const previousStartDate = new Date(currentStartDate.getTime() - daysWindow * 24 * 60 * 60 * 1000);

      const { data: storesData, error: storesError } = await supabase
        .from('stores')
        .select('id')
        .eq('user_id', userId);

      if (storesError) {
        throw storesError;
      }

      const storeIds = ((storesData || []) as StoreRow[]).map((store) => store.id);

      if (storeIds.length === 0) {
        setAnalyticsData(INITIAL_ANALYTICS_DATA);
        setDailyData([]);
        setTopProducts([]);
        setBotPerformance([]);

        analyticsDataCache.set(cacheKey, {
          analyticsData: INITIAL_ANALYTICS_DATA,
          dailyData: [],
          topProducts: [],
          botPerformance: [],
          fetchedAt: Date.now(),
        });
        return;
      }

      const [currentOrdersResult, previousOrdersResult] = await Promise.all([
        supabase
          .from('orders')
          .select(
            `
            id,
            total_amount,
            telegram_user_id,
            created_at,
            order_items (
              product_id,
              product_name,
              quantity,
              total,
              products (
                name
              )
            )
          `,
          )
          .in('store_id', storeIds)
          .eq('payment_status', 'paid')
          .gte('created_at', currentStartDate.toISOString()),
        supabase
          .from('orders')
          .select('id, total_amount, telegram_user_id, created_at')
          .in('store_id', storeIds)
          .eq('payment_status', 'paid')
          .gte('created_at', previousStartDate.toISOString())
          .lt('created_at', currentStartDate.toISOString()),
      ]);

      if (currentOrdersResult.error) {
        throw currentOrdersResult.error;
      }

      if (previousOrdersResult.error) {
        throw previousOrdersResult.error;
      }

      const currentOrders: OrderRow[] = (currentOrdersResult.data || []).map((order) => ({
        id: String(order.id),
        total_amount: order.total_amount,
        telegram_user_id: order.telegram_user_id,
        created_at: order.created_at,
        order_items: (order.order_items || []).map((item) => ({
          product_id: item.product_id,
          product_name: item.product_name,
          quantity: item.quantity,
          total: item.total,
          products: Array.isArray(item.products)
            ? item.products.map((product) => ({ name: product?.name ?? null }))
            : null,
        })),
      }));

      const previousOrders: PreviousOrderRow[] = (previousOrdersResult.data || []).map((order) => ({
        id: String(order.id),
        total_amount: order.total_amount,
        telegram_user_id: order.telegram_user_id,
        created_at: order.created_at,
      }));

      const totalRevenue = currentOrders.reduce((sum, order) => sum + toNumber(order.total_amount), 0);
      const totalOrders = currentOrders.length;
      const currentCustomers = new Set(
        currentOrders
          .map((order) => normalizeCustomerId(order.telegram_user_id))
          .filter(Boolean),
      ).size;

      const previousRevenue = previousOrders.reduce((sum, order) => sum + toNumber(order.total_amount), 0);
      const previousOrdersCount = previousOrders.length;
      const previousCustomers = new Set(
        previousOrders
          .map((order) => normalizeCustomerId(order.telegram_user_id))
          .filter(Boolean),
      ).size;

      const updatedAnalyticsData: AnalyticsData = {
        totalRevenue,
        totalOrders,
        totalCustomers: currentCustomers,
        averageOrderValue: totalOrders > 0 ? totalRevenue / totalOrders : 0,
        revenueGrowth: calculateGrowth(totalRevenue, previousRevenue),
        ordersGrowth: calculateGrowth(totalOrders, previousOrdersCount),
        customersGrowth: calculateGrowth(currentCustomers, previousCustomers),
      };

      setAnalyticsData(updatedAnalyticsData);
      const nextDailyData = processDailyData(currentOrders, daysWindow);
      const nextTopProducts = processTopProducts(currentOrders);
      const nextBotPerformance = await fetchBotPerformance(userId);

      setDailyData(nextDailyData);
      setTopProducts(nextTopProducts);
      setBotPerformance(nextBotPerformance);

      analyticsDataCache.set(cacheKey, {
        analyticsData: updatedAnalyticsData,
        dailyData: nextDailyData,
        topProducts: nextTopProducts,
        botPerformance: nextBotPerformance,
        fetchedAt: Date.now(),
      });

      void refetchActivities();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Gagal memuat data analytics');
    } finally {
      setLoading(false);
    }
  }, [fetchBotPerformance, refetchActivities, supabase, timeframe]);

  useEffect(() => {
    void fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
          <span className="ml-2 text-white/70">Memuat data analytics...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 space-y-6">
        <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
          <h3 className="text-red-400 font-semibold mb-2">Error</h3>
          <p className="text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setLoading(true);
              void fetchAnalyticsData();
            }}
            className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const timeframeLabel = TIMEFRAME_CONFIG[timeframe].label;
  const maxRevenue = Math.max(...dailyData.map((entry) => entry.revenue), 1);
  const maxOrders = Math.max(...dailyData.map((entry) => entry.orders), 1);
  const maxCustomers = Math.max(...dailyData.map((entry) => entry.customers), 1);
  const selectedMaxValue = selectedMetric === 'revenue' ? maxRevenue : selectedMetric === 'orders' ? maxOrders : maxCustomers;

  const metricCards: MetricCardConfig[] = [
    {
      key: 'revenue',
      title: 'Total Revenue',
      value: formatCurrency(analyticsData.totalRevenue),
      growth: analyticsData.revenueGrowth,
      icon: DollarSign,
      iconBoxClassName: 'bg-green-500/20 border border-green-500/30',
      iconClassName: 'text-green-400',
      growthPositiveClassName: 'bg-green-100 text-green-800 border-green-200',
      subLabel: 'vs periode sebelumnya',
    },
    {
      key: 'orders',
      title: 'Total Orders',
      value: formatNumber(analyticsData.totalOrders),
      growth: analyticsData.ordersGrowth,
      icon: ShoppingCart,
      iconBoxClassName: 'bg-blue-500/20 border border-blue-500/30',
      iconClassName: 'text-blue-400',
      growthPositiveClassName: 'bg-blue-100 text-blue-800 border-blue-200',
      subLabel: timeframeLabel,
    },
    {
      key: 'customers',
      title: 'Total Customers',
      value: formatNumber(analyticsData.totalCustomers),
      growth: analyticsData.customersGrowth,
      icon: Users,
      iconBoxClassName: 'bg-purple-500/20 border border-purple-500/30',
      iconClassName: 'text-purple-400',
      growthPositiveClassName: 'bg-purple-100 text-purple-800 border-purple-200',
      subLabel: 'Customer unik',
    },
  ];

  const customerInsights: CustomerInsightItem[] = [
    {
      metric: 'Customer Growth',
      value: formatSignedPercentage(analyticsData.customersGrowth),
      change: formatSignedPercentage(analyticsData.customersGrowth),
      trend: analyticsData.customersGrowth >= 0 ? 'up' : 'down',
    },
    {
      metric: 'Avg Order Value',
      value: formatCurrency(Math.round(analyticsData.averageOrderValue)),
      change: formatSignedPercentage(analyticsData.revenueGrowth),
      trend: analyticsData.revenueGrowth >= 0 ? 'up' : 'down',
    },
    {
      metric: 'Orders Growth',
      value: formatSignedPercentage(analyticsData.ordersGrowth),
      change: formatSignedPercentage(analyticsData.ordersGrowth),
      trend: analyticsData.ordersGrowth >= 0 ? 'up' : 'down',
    },
    {
      metric: 'Revenue Growth',
      value: formatSignedPercentage(analyticsData.revenueGrowth),
      change: formatSignedPercentage(analyticsData.revenueGrowth),
      trend: analyticsData.revenueGrowth >= 0 ? 'up' : 'down',
    },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Analytics Dashboard</h1>
          <p className="text-white/70 mt-1 text-sm sm:text-base">Analisis mendalam performa toko digital Anda</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto">
          <select
            value={timeframe}
            onChange={(event) => setTimeframe(event.target.value as TimeframeKey)}
            className={`bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-3 sm:px-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent ${styles['touch-target']}`}
          >
            {(Object.keys(TIMEFRAME_CONFIG) as TimeframeKey[]).map((timeframeKey) => (
              <option key={timeframeKey} value={timeframeKey}>{TIMEFRAME_CONFIG[timeframeKey].label}</option>
            ))}
          </select>

          <div className="flex gap-2 sm:gap-3">
            <button
              type="button"
              className={`bg-slate-700/60 hover:bg-slate-700/80 text-white/90 border border-slate-600/50 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm flex-1 sm:flex-none justify-center ${styles['touch-target']}`}
              onClick={() => setShowTutorialModal(true)}
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Tutorial</span>
              <span className="sm:hidden">Bantuan</span>
            </button>

            <button
              type="button"
              className={`bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm flex-1 sm:flex-none justify-center ${styles['touch-target']}`}
            >
              <Filter className="w-4 h-4" />
              <span>Filter</span>
            </button>

            <button
              type="button"
              className={`bg-green-500/20 hover:bg-green-500/30 text-green-400 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm flex-1 sm:flex-none justify-center ${styles['touch-target']}`}
            >
              <Download className="w-4 h-4" />
              <span>Export</span>
            </button>
          </div>
        </div>
      </div>

      <ResponsiveModal
        isOpen={showTutorialModal}
        onClose={() => setShowTutorialModal(false)}
        title="Panduan Analytics"
        size="lg"
        contentClassName="space-y-4"
      >
        <div className="space-y-3 text-sm text-white/80">
          <p>Gunakan halaman Analytics untuk memahami performa bisnis Anda:</p>
          <ul className="list-disc list-inside space-y-2">
            <li>Pilih timeframe (24h/7d/30d/90d) untuk mengubah periode analisis.</li>
            <li>Gunakan Filter untuk menyaring data sesuai kebutuhan.</li>
            <li>Perhatikan Key Metrics seperti Revenue, Orders, dan Customers.</li>
            <li>Scroll ke bawah untuk melihat tren harian dan aktivitas real-time.</li>
          </ul>
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3">
            <p className="text-blue-300">Tips: Bandingkan growth % untuk melihat tren kenaikan/penurunan.</p>
          </div>
        </div>
      </ResponsiveModal>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
        {metricCards.map((card) => {
          const Icon = card.icon;

          return (
            <div key={card.key} className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <div className={`p-2 sm:p-3 rounded-xl ${card.iconBoxClassName}`}>
                  <Icon className={`w-5 h-5 sm:w-6 sm:h-6 ${card.iconClassName}`} />
                </div>
                <span
                  className={`text-xs px-2 py-1 rounded-full border whitespace-nowrap ${card.growth >= 0 ? card.growthPositiveClassName : 'bg-red-100 text-red-800 border-red-200'}`}
                >
                  {formatSignedPercentage(card.growth)}
                </span>
              </div>
              <h3 className="text-white/70 text-xs sm:text-sm mb-1">{card.title}</h3>
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white break-words">{card.value}</p>
              <p className="text-white/50 text-xs mt-1 truncate">{card.subLabel}</p>
            </div>
          );
        })}

        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="p-2 sm:p-3 bg-orange-500/20 border border-orange-500/30 rounded-xl">
              <Activity className="w-5 h-5 sm:w-6 sm:h-6 text-orange-400" />
            </div>
            <span className="bg-orange-100 text-orange-800 text-xs px-2 py-1 rounded-full border border-orange-200 whitespace-nowrap">AOV</span>
          </div>
          <h3 className="text-white/70 text-xs sm:text-sm mb-1">Average Order Value</h3>
          <div className={`text-lg sm:text-xl lg:text-2xl font-bold text-white break-words ${styles['aov-value']}`}>
            {formatCurrency(Math.round(analyticsData.averageOrderValue))}
          </div>
          <p className="text-white/50 text-xs mt-1">Rata-rata per order</p>
        </div>
      </div>

      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 sm:mb-6 gap-3 sm:gap-4">
          <div className="flex-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-white truncate">Revenue Trend</h2>
            <p className="text-white/60 text-xs sm:text-sm">Tren pendapatan {timeframeLabel}</p>
          </div>
          <div className={`flex gap-1 sm:gap-2 w-full sm:w-auto overflow-x-auto ${styles['horizontal-scroll']}`}>
            {METRIC_OPTIONS.map((metricOption) => (
              <button
                key={metricOption.key}
                type="button"
                onClick={() => setSelectedMetric(metricOption.key)}
                className={`px-2 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium transition-all duration-300 whitespace-nowrap flex-shrink-0 ${styles['touch-target']} ${selectedMetric === metricOption.key ? 'bg-blue-500/30 text-blue-300 border border-blue-500/50' : 'bg-slate-600/30 text-white/70 hover:bg-slate-600/50 active:bg-slate-600/70'}`}
              >
                {metricOption.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 sm:space-y-4">
          {dailyData.length > 0 ? (
            dailyData.map((day, index) => {
              const value = getMetricValue(day, selectedMetric);
              const percentage = selectedMaxValue > 0 ? (value / selectedMaxValue) * 100 : 0;
              const displayDate = new Date(day.date).toLocaleDateString('id-ID', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              });
              const mobileDate = new Date(day.date).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'numeric',
              });

              return (
                <div key={day.date} className="flex items-center gap-2 sm:gap-4">
                  <div className="w-12 sm:w-16 text-white/70 text-xs font-medium flex-shrink-0">
                    <span className="sm:hidden">{mobileDate}</span>
                    <span className="hidden sm:block">{displayDate}</span>
                  </div>
                  <div className="flex-1 bg-slate-600/30 rounded-full h-6 sm:h-8 relative overflow-hidden min-w-0">
                    <div
                      className="absolute inset-y-0 left-0 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full transition-all duration-700"
                      style={{
                        width: `${percentage}%`,
                        transitionDelay: `${index * 100}ms`,
                      }}
                    />
                    <div className="absolute inset-0 flex items-center px-2 sm:px-3">
                      <span className="text-white text-xs sm:text-sm font-medium truncate">
                        {getMetricValueLabel(value, selectedMetric)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-6 sm:py-8">
              <p className="text-white/50 text-sm">Belum ada data untuk periode ini</p>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6">
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <h2 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">Top Products</h2>
          <div className="space-y-3 sm:space-y-4">
            {topProducts.length > 0 ? (
              topProducts.map((product, index) => (
                <div key={product.id} className="flex items-center justify-between p-3 sm:p-4 bg-slate-800/50 rounded-xl border border-slate-600/30 gap-3">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <div className="w-7 h-7 sm:w-8 sm:h-8 bg-gradient-to-br from-orange-500 to-red-500 rounded-lg flex items-center justify-center flex-shrink-0">
                      <span className="text-white font-bold text-xs sm:text-sm">#{index + 1}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-white font-medium text-xs sm:text-sm truncate">{product.name}</h4>
                      <p className="text-white/60 text-xs">{product.sales} terjual</p>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-white font-semibold text-xs sm:text-sm">{formatCurrency(product.revenue)}</p>
                    <p className="text-white/50 text-xs">{product.sales} pcs</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 sm:py-8">
                <p className="text-white/50 text-sm">Belum ada data produk</p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <h2 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">Bot Performance</h2>
          <div className="space-y-3 sm:space-y-4">
            {botPerformance.length > 0 ? (
              botPerformance.map((bot) => (
                <div key={bot.id} className="p-3 sm:p-4 bg-slate-800/50 rounded-xl border border-slate-600/30">
                  <div className="flex items-center justify-between mb-3 gap-2">
                    <h4 className="text-white font-medium text-sm sm:text-base truncate min-w-0 flex-1">{bot.name}</h4>
                    <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded-full border border-green-200 whitespace-nowrap flex-shrink-0">
                      {bot.responseRate}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm">
                    <div>
                      <p className="text-white/60">Total Chats</p>
                      <p className="text-white font-semibold">{formatNumber(bot.totalChats)}</p>
                    </div>
                    <div>
                      <p className="text-white/60">Active Users</p>
                      <p className="text-white font-semibold">{formatNumber(bot.activeUsers)}</p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-white/60 mb-1">
                      <span>Response Rate</span>
                      <span>{bot.responseRate}%</span>
                    </div>
                    <div className="w-full bg-slate-600/30 rounded-full h-2">
                      <div
                        className="bg-gradient-to-r from-green-500 to-green-400 h-2 rounded-full transition-all duration-700"
                        style={{ width: `${bot.responseRate}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 sm:py-8">
                <p className="text-white/50 text-sm">Belum ada data bot</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
        <h2 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">Customer Insights</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
          {customerInsights.map((insight) => (
            <div key={insight.metric} className="p-3 sm:p-4 bg-slate-800/50 rounded-xl border border-slate-600/30">
              <div className="flex items-center justify-between mb-2 gap-2">
                <h4 className="text-white/70 text-xs sm:text-sm truncate min-w-0 flex-1">{insight.metric}</h4>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {insight.trend === 'up' ? (
                    <TrendingUp className="w-3 h-3 text-green-400" />
                  ) : (
                    <TrendingDown className="w-3 h-3 text-red-400" />
                  )}
                  <span className={`text-xs whitespace-nowrap ${insight.trend === 'up' ? 'text-green-400' : 'text-red-400'}`}>
                    {insight.change}
                  </span>
                </div>
              </div>
              <p className="text-white font-bold text-lg sm:text-xl break-words">{insight.value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
        <div className="flex items-center justify-between mb-4 sm:mb-6 gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-white truncate min-w-0 flex-1">Real-time Activity</h2>
          <div className="flex items-center gap-2 flex-shrink-0">
            {activitiesLoading && (
              <div className="flex items-center gap-2 text-white/50">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-xs hidden sm:inline">Loading...</span>
              </div>
            )}
            {activitiesError && (
              <button
                type="button"
                onClick={refetchActivities}
                className={`text-xs text-red-400 hover:text-red-300 transition-colors px-2 py-1 rounded ${styles['touch-target']}`}
              >
                Retry
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2 sm:space-y-3">
          {activitiesLoading ? (
            Array.from({ length: 8 }).map((_, index) => (
              <div key={`activity-skeleton-${index}`} className="flex items-center gap-3 sm:gap-4 p-3 bg-slate-800/30 rounded-lg animate-pulse">
                <div className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-600 rounded-lg flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="h-3 sm:h-4 bg-slate-600 rounded w-3/4 mb-2" />
                  <div className="h-2 sm:h-3 bg-slate-700 rounded w-1/2" />
                </div>
              </div>
            ))
          ) : activitiesError ? (
            <div className="text-center py-6 sm:py-8">
              <p className="text-red-400 text-sm mb-2">Gagal memuat aktivitas real-time</p>
              <button
                type="button"
                onClick={refetchActivities}
                className={`text-xs text-blue-400 hover:text-blue-300 transition-colors px-3 py-2 rounded-lg ${styles['touch-target']}`}
              >
                Coba lagi
              </button>
            </div>
          ) : realTimeActivities.length > 0 ? (
            realTimeActivities.map((activity) => (
              <div key={activity.id} className={`flex items-center gap-3 sm:gap-4 p-3 bg-slate-800/30 rounded-lg hover:bg-slate-800/50 transition-colors ${styles['touch-target']}`}>
                <div className={`p-2 rounded-lg flex-shrink-0 ${getActivityTypeColors(activity.type)}`}>
                  <span className="text-sm">{activity.icon}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-xs sm:text-sm break-words">{activity.message}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <Clock className="w-3 h-3 text-white/50 flex-shrink-0" />
                    <span className="text-white/50 text-xs truncate">{activity.time}</span>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="text-center py-6 sm:py-8">
              <Activity className="w-10 h-10 sm:w-12 sm:h-12 text-white/30 mx-auto mb-3" />
              <p className="text-white/50 text-sm">Belum ada aktivitas dalam 24 jam terakhir</p>
              <p className="text-white/30 text-xs mt-1 px-4">Aktivitas akan muncul saat ada interaksi dengan bot atau transaksi</p>
            </div>
          )}
        </div>

        {!activitiesLoading && realTimeActivities.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-600/30">
            <button
              type="button"
              onClick={refetchActivities}
              className={`w-full text-center text-xs text-white/50 hover:text-white/70 transition-colors flex items-center justify-center gap-2 py-2 rounded-lg ${styles['touch-target']}`}
            >
              <RefreshCw className="w-3 h-3" />
              <span className="hidden sm:inline">Refresh aktivitas</span>
              <span className="sm:hidden">Refresh</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
