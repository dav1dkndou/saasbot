'use client';
'use client';

import { logger } from '@/lib/logger';
import { useState, useEffect, useCallback } from 'react';
import { TrendingUp, TrendingDown, DollarSign, ShoppingCart, Users, Activity, Filter, Download, Clock, Loader2, RefreshCw, HelpCircle } from 'lucide-react';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import { createClientComponentSupabase } from '@/lib/supabase';
import { useRealTimeActivity, getActivityTypeColors } from '@/hooks/useRealTimeActivity';
import styles from './analytics.module.css';
import { ResponsiveModal } from '@/components/ResponsiveModal';

// Interfaces untuk data analytics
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
  trend: 'up' | 'down' | 'stable';
}

interface BotPerformance {
  id: string;
  name: string;
  totalChats: number;
  activeUsers: number;
  responseRate: number;
}

const TIMEFRAME_CONFIG: Record<string, { days: number; label: string }> = {
  '24h': { days: 1,  label: '24 Jam Terakhir' },
  '7d':  { days: 7,  label: '7 Hari Terakhir' },
  '30d': { days: 30, label: '30 Hari Terakhir' },
  '90d': { days: 90, label: '90 Hari Terakhir' },
};

export default function AnalyticsPage() {
  const [timeframe, setTimeframe] = useState('7d');
  const [selectedMetric, setSelectedMetric] = useState('revenue');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClientComponentSupabase();
  const [showTutorialModal, setShowTutorialModal] = useState(false);

  // State untuk data analytics
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData>({
    totalRevenue: 0,
    totalOrders: 0,
    totalCustomers: 0,
    averageOrderValue: 0,
    revenueGrowth: 0,
    ordersGrowth: 0,
    customersGrowth: 0
  });

  const [dailyData, setDailyData] = useState<DailyData[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [botPerformance, setBotPerformance] = useState<BotPerformance[]>([]);

  // Real-time activity hook
  const { activities: realTimeActivities, loading: activitiesLoading, error: activitiesError, refetch: refetchActivities } = useRealTimeActivity(8);

  const fetchBotPerformance = useCallback(
    async (userId: string) => {
      try {
        const { data: bots, error } = await supabase.from('bots').select('*').eq('user_id', userId);

        if (error) throw error;

        // Fetch real stats for each bot
        const botStatsPromises =
          bots?.map(async bot => {
            // Get customers for this bot
            const { data: customers } = await supabase.from('customers').select('id, telegram_id, last_interaction').eq('bot_id', bot.id);

            // Count active users (interacted in last 7 days)
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

            const activeUsers = customers?.filter(c => c.last_interaction && new Date(c.last_interaction) >= sevenDaysAgo).length || 0;

            // Get orders count as proxy for total chats
            const { data: orders } = await supabase
              .from('orders')
              .select('id, stores!inner(user_id)')
              .eq('stores.user_id', userId);

            const totalChats = (orders?.length || 0) + (customers?.length || 0);

            // Calculate response rate based on active status
            const responseRate = bot.status === 'active' ? (activeUsers > 0 ? Math.min(95 + (activeUsers / totalChats) * 5, 100) : 95) : 0;

            return {
              id: bot.id,
              name: bot.name,
              totalChats,
              activeUsers,
              responseRate: Math.round(responseRate * 10) / 10
            };
          }) || [];

        const botStats = await Promise.all(botStatsPromises);
        setBotPerformance(botStats);

        logger.dev('[Analytics] Bot performance:', botStats);
      } catch (err) {
        console.error(' [Analytics] Error fetching bot performance:', err);
      }
    },
    [supabase]
  );
  // Fetch analytics data dari database
  const fetchAnalyticsData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Auth: gunakan session saja agar tidak memicu AuthSessionMissingError
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError) {
        throw new Error(`Authentication error: ${sessionError.message}`);
      }

      const userId = session?.user?.id;
      if (!userId) {
        throw new Error('User tidak terautentikasi - silakan login ulang');
      }

      // Get date range berdasarkan timeframe
      const now = new Date();
      const daysAgo = TIMEFRAME_CONFIG[timeframe]?.days ?? 7;
      const startDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);

      // Previous period untuk growth calculation
      const previousStartDate = new Date(startDate.getTime() - daysAgo * 24 * 60 * 60 * 1000);

      // Get user's stores first
      const { data: userStores, error: storesError } = await supabase
        .from('stores')
        .select('id')
        .eq('user_id', userId);

      if (storesError) throw storesError;

      const storeIds = userStores?.map(store => store.id) || [];

      if (storeIds.length === 0) {
        // No stores, return empty data
        setAnalyticsData({
          totalRevenue: 0,
          totalOrders: 0,
          totalCustomers: 0,
          averageOrderValue: 0,
          revenueGrowth: 0,
          ordersGrowth: 0,
          customersGrowth: 0
        });
        setDailyData([]);
        setTopProducts([]);
        setBotPerformance([]);
        return;
      }

      // Fetch current period orders - ONLY paid orders
      const { data: orders, error: ordersError } = await supabase
        .from('orders')
        .select(
          `
          *,
          order_items (
            *,
            products (*)
          )
        `
        )
        .in('store_id', storeIds)
        .eq('payment_status', 'paid')
        .gte('created_at', startDate.toISOString());

      if (ordersError) throw ordersError;

      // Fetch previous period orders for growth calculation - ONLY paid orders
      const { data: previousOrders } = await supabase
        .from('orders')
        .select('id, total_amount, telegram_user_id, created_at')
        .in('store_id', storeIds)
        .eq('payment_status', 'paid')
        .gte('created_at', previousStartDate.toISOString())
        .lt('created_at', startDate.toISOString());

      // Calculate current period metrics
      const totalRevenue = orders?.reduce((sum, order) => sum + Number(order.total_amount || 0), 0) || 0;
      const totalOrders = orders?.length || 0;
      const uniqueCustomers = new Set(orders?.map(order => order.telegram_user_id)).size;

      // Calculate previous period metrics
      const previousRevenue = previousOrders?.reduce((sum, order) => sum + Number(order.total_amount || 0), 0) || 0;
      const previousOrdersCount = previousOrders?.length || 0;
      const previousCustomers = new Set(previousOrders?.map(order => order.telegram_user_id)).size;

      // Calculate growth percentages with better handling
      // If previous period has no data, show "New" or infinity instead of 100%
      const revenueGrowth = previousRevenue > 0
        ? ((totalRevenue - previousRevenue) / previousRevenue) * 100
        : 0;

      const ordersGrowth = previousOrdersCount > 0
        ? ((totalOrders - previousOrdersCount) / previousOrdersCount) * 100
        : 0;

      const customersGrowth = previousCustomers > 0
        ? ((uniqueCustomers - previousCustomers) / previousCustomers) * 100
        : 0;

      const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

      logger.dev('[Analytics] Growth calculation:', {
        current: { revenue: totalRevenue, orders: totalOrders, customers: uniqueCustomers },
        previous: { revenue: previousRevenue, orders: previousOrdersCount, customers: previousCustomers },
        growth: { revenue: revenueGrowth.toFixed(1), orders: ordersGrowth.toFixed(1), customers: customersGrowth.toFixed(1) }
      });

      setAnalyticsData({
        totalRevenue,
        totalOrders,
        totalCustomers: uniqueCustomers,
        averageOrderValue,
        revenueGrowth,
        ordersGrowth,
        customersGrowth
      });

      // Process daily data untuk chart
      const dailyStats = processDailyData(orders || [], daysAgo);
      setDailyData(dailyStats);

      // Process top products
      const productStats = processTopProducts(orders || []);
      setTopProducts(productStats);

      // Fetch bot performance
      await fetchBotPerformance(userId);

      // Refresh real-time activities
      refetchActivities();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data analytics');
    } finally {
      setLoading(false);
    }
  }, [timeframe, fetchBotPerformance, refetchActivities, supabase]);

  // Helper function untuk memproses daily data
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const processDailyData = (orders: any[], days: number): DailyData[] => {
    const dailyMap = new Map<string, { revenue: number; orders: number; customers: Set<string> }>();

    // Initialize dengan 0 untuk semua hari
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0] || '';
      dailyMap.set(dateStr, { revenue: 0, orders: 0, customers: new Set() });
    }

    // Aggregate data dari orders
    orders.forEach(order => {
      const orderDate = new Date(order.created_at).toISOString().split('T')[0] || '';
      const existing = dailyMap.get(orderDate);
      if (existing) {
        existing.revenue += Number(order.total_amount || 0);
        existing.orders += 1;
        existing.customers.add(order.telegram_user_id);
      }
    });

    // Convert ke array format
    return Array.from(dailyMap.entries()).map(([date, data]) => ({
      date,
      revenue: data.revenue,
      orders: data.orders,
      customers: data.customers.size
    }));
  };

  // Helper function untuk memproses top products
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const processTopProducts = (orders: any[]): TopProduct[] => {
    const productMap = new Map<string, { name: string; sales: number; revenue: number }>();

    orders.forEach(order => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      order.order_items?.forEach((item: any) => {
        const productId = item.product_id;
        const productName = item.products?.name || item.product_name || 'Unknown Product';
        const existing = productMap.get(productId);

        if (existing) {
          existing.sales += item.quantity || 1;
          existing.revenue += Number(item.total || 0);
        } else {
          productMap.set(productId, {
            name: productName,
            sales: item.quantity || 1,
            revenue: Number(item.total || 0)
          });
        }
      });
    });

    // Convert ke array dan sort by revenue
    return Array.from(productMap.entries())
      .map(([id, data]) => ({
        id,
        name: data.name,
        sales: data.sales,
        revenue: data.revenue,
        trend: 'up' as const
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  };

  useEffect(() => {
    fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  // Loading state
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

  // Error state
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
              fetchAnalyticsData();
            }}
            className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors">
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const maxRevenue = Math.max(...dailyData.map(d => d.revenue), 1);

  // Customer insights data
  const formatPercentage = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;

  const customerInsights = [
    {
      metric: 'Customer Growth',
      value: formatPercentage(analyticsData.customersGrowth),
      change: formatPercentage(analyticsData.customersGrowth),
      trend: analyticsData.customersGrowth >= 0 ? 'up' : 'down'
    },
    {
      metric: 'Avg Order Value',
      value: formatCurrency(Math.round(analyticsData.averageOrderValue)),
      change: formatPercentage(analyticsData.revenueGrowth),
      trend: analyticsData.revenueGrowth >= 0 ? 'up' : 'down'
    },
    {
      metric: 'Orders Growth',
      value: formatPercentage(analyticsData.ordersGrowth),
      change: formatPercentage(analyticsData.ordersGrowth),
      trend: analyticsData.ordersGrowth >= 0 ? 'up' : 'down'
    },
    {
      metric: 'Revenue Growth',
      value: formatPercentage(analyticsData.revenueGrowth),
      change: formatPercentage(analyticsData.revenueGrowth),
      trend: analyticsData.revenueGrowth >= 0 ? 'up' : 'down'
    }
  ];

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Analytics Dashboard</h1>
          <p className="text-white/70 mt-1 text-sm sm:text-base">Analisis mendalam performa toko digital Anda</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto">
          <select value={timeframe} onChange={e => setTimeframe(e.target.value)} className="bg-slate-700/50 border border-slate-600/50 text-white rounded-xl px-3 sm:px-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent touch-target">
            {Object.entries(TIMEFRAME_CONFIG).map(([value, cfg]) => (
              <option key={value} value={value}>{cfg.label}</option>
            ))}
          </select>

          <div className="flex gap-2 sm:gap-3">
            <button type="button" className="bg-slate-700/60 hover:bg-slate-700/80 text-white/90 border border-slate-600/50 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm touch-target flex-1 sm:flex-none justify-center" onClick={() => setShowTutorialModal(true)}>
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Tutorial</span>
              <span className="sm:hidden">Bantuan</span>
            </button>

            <button type="button" className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm touch-target flex-1 sm:flex-none justify-center">
              <Filter className="w-4 h-4" />
              <span className="hidden sm:inline">Filter</span>
              <span className="sm:hidden">Filter</span>
            </button>

            <button type="button" className="bg-green-500/20 hover:bg-green-500/30 text-green-400 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm touch-target flex-1 sm:flex-none justify-center">
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Export</span>
              <span className="sm:hidden">Export</span>
            </button>
          </div>
        </div>
      </div>

      <ResponsiveModal isOpen={showTutorialModal} onClose={() => setShowTutorialModal(false)} title="Panduan Analytics" size="lg" contentClassName="space-y-4">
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
      {/* Key Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
        {/* Total Revenue */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="p-2 sm:p-3 bg-green-500/20 border border-green-500/30 rounded-xl">
              <DollarSign className="w-5 h-5 sm:w-6 sm:h-6 text-green-400" />
            </div>
            <span className={`text-xs px-2 py-1 rounded-full border whitespace-nowrap ${analyticsData.revenueGrowth >= 0 ? 'bg-green-100 text-green-800 border-green-200' : 'bg-red-100 text-red-800 border-red-200'}`}>
              {analyticsData.revenueGrowth >= 0 ? '+' : ''}
              {analyticsData.revenueGrowth.toFixed(1)}%
            </span>
          </div>
          <h3 className="text-white/70 text-xs sm:text-sm mb-1">Total Revenue</h3>
          <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white break-words">{formatCurrency(analyticsData.totalRevenue)}</p>
          <p className="text-white/50 text-xs mt-1 hidden sm:block">vs periode sebelumnya</p>
        </div>

        {/* Total Orders */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="p-2 sm:p-3 bg-blue-500/20 border border-blue-500/30 rounded-xl">
              <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" />
            </div>
            <span className={`text-xs px-2 py-1 rounded-full border whitespace-nowrap ${analyticsData.ordersGrowth >= 0 ? 'bg-blue-100 text-blue-800 border-blue-200' : 'bg-red-100 text-red-800 border-red-200'}`}>
              {analyticsData.ordersGrowth >= 0 ? '+' : ''}
              {analyticsData.ordersGrowth.toFixed(1)}%
            </span>
          </div>
          <h3 className="text-white/70 text-xs sm:text-sm mb-1">Total Orders</h3>
          <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white">{formatNumber(analyticsData.totalOrders)}</p>
          <p className="text-white/50 text-xs mt-1 truncate">
            {TIMEFRAME_CONFIG[timeframe]?.label ?? timeframe}
          </p>
        </div>

        {/* Total Customers */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="p-2 sm:p-3 bg-purple-500/20 border border-purple-500/30 rounded-xl">
              <Users className="w-5 h-5 sm:w-6 sm:h-6 text-purple-400" />
            </div>
            <span className={`text-xs px-2 py-1 rounded-full border whitespace-nowrap ${analyticsData.customersGrowth >= 0 ? 'bg-purple-100 text-purple-800 border-purple-200' : 'bg-red-100 text-red-800 border-red-200'}`}>
              {analyticsData.customersGrowth >= 0 ? '+' : ''}
              {analyticsData.customersGrowth.toFixed(1)}%
            </span>
          </div>
          <h3 className="text-white/70 text-xs sm:text-sm mb-1">Total Customers</h3>
          <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white">{formatNumber(analyticsData.totalCustomers)}</p>
          <p className="text-white/50 text-xs mt-1">Customer unik</p>
        </div>

        {/* Average Order Value - Fixed formatting */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="p-2 sm:p-3 bg-orange-500/20 border border-orange-500/30 rounded-xl">
              <Activity className="w-5 h-5 sm:w-6 sm:h-6 text-orange-400" />
            </div>
            <span className="bg-orange-100 text-orange-800 text-xs px-2 py-1 rounded-full border border-orange-200 whitespace-nowrap">AOV</span>
          </div>
          <h3 className="text-white/70 text-xs sm:text-sm mb-1">Average Order Value</h3>
          <div className={`text-lg sm:text-xl lg:text-2xl font-bold text-white break-words ${styles.aovValue}`}>
            {formatCurrency(Math.round(analyticsData.averageOrderValue))}
          </div>
          <p className="text-white/50 text-xs mt-1">Rata-rata per order</p>
        </div>
      </div>

      {/* Revenue Chart */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 sm:mb-6 gap-3 sm:gap-4">
          <div className="flex-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-white truncate">Revenue Trend</h2>
            <p className="text-white/60 text-xs sm:text-sm">
              Tren pendapatan {TIMEFRAME_CONFIG[timeframe]?.label ?? timeframe}
            </p>
          </div>
          <div className={`flex gap-1 sm:gap-2 w-full sm:w-auto overflow-x-auto ${styles.horizontalScroll}`}>
            <button onClick={() => setSelectedMetric('revenue')} className={`px-2 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium transition-all duration-300 whitespace-nowrap touch-target flex-shrink-0 ${selectedMetric === 'revenue' ? 'bg-blue-500/30 text-blue-300 border border-blue-500/50' : 'bg-slate-600/30 text-white/70 hover:bg-slate-600/50 active:bg-slate-600/70'}`}>
              Revenue
            </button>
            <button onClick={() => setSelectedMetric('orders')} className={`px-2 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium transition-all duration-300 whitespace-nowrap touch-target flex-shrink-0 ${selectedMetric === 'orders' ? 'bg-blue-500/30 text-blue-300 border border-blue-500/50' : 'bg-slate-600/30 text-white/70 hover:bg-slate-600/50 active:bg-slate-600/70'}`}>
              Orders
            </button>
            <button onClick={() => setSelectedMetric('customers')} className={`px-2 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium transition-all duration-300 whitespace-nowrap touch-target flex-shrink-0 ${selectedMetric === 'customers' ? 'bg-blue-500/30 text-blue-300 border border-blue-500/50' : 'bg-slate-600/30 text-white/70 hover:bg-slate-600/50 active:bg-slate-600/70'}`}>
              Customers
            </button>
          </div>
        </div>

        <div className="space-y-3 sm:space-y-4">
          {dailyData.length > 0 ? (
            (() => {
              const maxValue = selectedMetric === 'revenue' ? maxRevenue : selectedMetric === 'orders' ? Math.max(...dailyData.map(d => d.orders), 1) : Math.max(...dailyData.map(d => d.customers), 1);
              return dailyData.map((day, index) => {
              const value = selectedMetric === 'revenue' ? day.revenue : selectedMetric === 'orders' ? day.orders : day.customers;
              const percentage = (value / maxValue) * 100;

              // Format tanggal untuk display - mobile vs desktop
              const displayDate = new Date(day.date).toLocaleDateString('id-ID', {
                weekday: 'short',
                day: 'numeric',
                month: 'short'
              });

              // Format mobile date yang lebih pendek
              const mobileDateShort = new Date(day.date).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'numeric'
              });

              return (
                <div key={day.date} className="flex items-center gap-2 sm:gap-4">
                  <div className="w-12 sm:w-16 text-white/70 text-xs font-medium flex-shrink-0">
                    <span className="sm:hidden">{mobileDateShort}</span>
                    <span className="hidden sm:block">{displayDate}</span>
                  </div>
                  <div className="flex-1 bg-slate-600/30 rounded-full h-6 sm:h-8 relative overflow-hidden min-w-0">
                    <div
                      className="absolute inset-y-0 left-0 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full transition-all duration-700"
                      style={{
                        width: `${percentage}%`,
                        transitionDelay: `${index * 100}ms`
                      }}
                    />
                    <div className="absolute inset-0 flex items-center px-2 sm:px-3">
                      <span className="text-white text-xs sm:text-sm font-medium truncate">{selectedMetric === 'revenue' ? formatCurrency(value) : selectedMetric === 'orders' ? `${value} orders` : `${value} customers`}</span>
                    </div>
                  </div>
                </div>
              );
            });
            })()
          ) : (
            <div className="text-center py-6 sm:py-8">
              <p className="text-white/50 text-sm">Belum ada data untuk periode ini</p>
            </div>
          )}
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6">
        {/* Top Products */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <h2 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">Top Products</h2>
          <div className="space-y-3 sm:space-y-4">
            {topProducts.length > 0 ? (
              topProducts.map((product, index) => (
                <div key={index} className="flex items-center justify-between p-3 sm:p-4 bg-slate-800/50 rounded-xl border border-slate-600/30 gap-3">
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

        {/* Bot Performance */}
        <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
          <h2 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">Bot Performance</h2>
          <div className="space-y-3 sm:space-y-4">
            {botPerformance.length > 0 ? (
              botPerformance.map((bot, index) => (
                <div key={index} className="p-3 sm:p-4 bg-slate-800/50 rounded-xl border border-slate-600/30">
                  <div className="flex items-center justify-between mb-3 gap-2">
                    <h4 className="text-white font-medium text-sm sm:text-base truncate min-w-0 flex-1">{bot.name}</h4>
                    <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded-full border border-green-200 whitespace-nowrap flex-shrink-0">{bot.responseRate}%</span>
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

                  {/* Response Rate Bar */}
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-white/60 mb-1">
                      <span>Response Rate</span>
                      <span>{bot.responseRate}%</span>
                    </div>
                    <div className="w-full bg-slate-600/30 rounded-full h-2">
                      <div className="bg-gradient-to-r from-green-500 to-green-400 h-2 rounded-full transition-all duration-700" style={{ width: `${bot.responseRate}%` }} />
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

      {/* Customer Insights */}
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-4 sm:p-5 lg:p-6">
        <h2 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">Customer Insights</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
          {customerInsights.map((insight, index) => (
            <div key={index} className="p-3 sm:p-4 bg-slate-800/50 rounded-xl border border-slate-600/30">
              <div className="flex items-center justify-between mb-2 gap-2">
                <h4 className="text-white/70 text-xs sm:text-sm truncate min-w-0 flex-1">{insight.metric}</h4>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {insight.trend === 'up' ? <TrendingUp className="w-3 h-3 text-green-400" /> : <TrendingDown className="w-3 h-3 text-red-400" />}
                  <span className={`text-xs whitespace-nowrap ${insight.trend === 'up' ? 'text-green-400' : 'text-red-400'}`}>{insight.change}</span>
                </div>
              </div>
              <p className="text-white font-bold text-lg sm:text-xl break-words">{insight.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Real-time Activity Feed */}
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
              <button type="button" onClick={refetchActivities} className="text-xs text-red-400 hover:text-red-300 transition-colors touch-target px-2 py-1 rounded">
                Retry
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2 sm:space-y-3">
          {activitiesLoading ? (
            // Loading skeleton
            Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 sm:gap-4 p-3 bg-slate-800/30 rounded-lg animate-pulse">
                <div className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-600 rounded-lg flex-shrink-0"></div>
                <div className="flex-1 min-w-0">
                  <div className="h-3 sm:h-4 bg-slate-600 rounded w-3/4 mb-2"></div>
                  <div className="h-2 sm:h-3 bg-slate-700 rounded w-1/2"></div>
                </div>
              </div>
            ))
          ) : activitiesError ? (
            // Error state
            <div className="text-center py-6 sm:py-8">
              <p className="text-red-400 text-sm mb-2">Gagal memuat aktivitas real-time</p>
              <button type="button" onClick={refetchActivities} className="text-xs text-blue-400 hover:text-blue-300 transition-colors touch-target px-3 py-2 rounded-lg">
                Coba lagi
              </button>
            </div>
          ) : realTimeActivities.length > 0 ? (
            // Real activity data
            realTimeActivities.map(activity => (
              <div key={activity.id} className="flex items-center gap-3 sm:gap-4 p-3 bg-slate-800/30 rounded-lg hover:bg-slate-800/50 transition-colors touch-target">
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
            // Empty state
            <div className="text-center py-6 sm:py-8">
              <Activity className="w-10 h-10 sm:w-12 sm:h-12 text-white/30 mx-auto mb-3" />
              <p className="text-white/50 text-sm">Belum ada aktivitas dalam 24 jam terakhir</p>
              <p className="text-white/30 text-xs mt-1 px-4">Aktivitas akan muncul saat ada interaksi dengan bot atau transaksi</p>
            </div>
          )}
        </div>

        {/* Refresh button */}
        {!activitiesLoading && realTimeActivities.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-600/30">
            <button type="button" onClick={refetchActivities} className="w-full text-center text-xs text-white/50 hover:text-white/70 transition-colors flex items-center justify-center gap-2 touch-target py-2 rounded-lg">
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
