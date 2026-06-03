import { createServiceRoleSupabase } from '@/lib/supabase';
import { SuperAdminGuard, OverviewCharts } from '@/features/super-admin';
import { DollarSign, Package, Users, Bot } from 'lucide-react';
import Link from 'next/link';

export const dynamic = 'auto';
export const revalidate = 120;

type TimeSeriesPoint = { x: string; y: number };

type OrderRow = {
  total_amount: number | null;
  created_at: string;
  payment_status: string | null;
  status: string | null;
};

type BotUsageRow = {
  date: string;
  count: number | null;
};

type DailyStatsRow = {
  date: string;
  revenue: number | null;
  orders_count: number | null;
};

type ChartSource = 'orders_30d' | 'daily_stats_30d' | 'orders_180d' | 'bot_usage_30d' | 'no_data';

type OverviewData = {
  totalRevenue: number;
  totalOrders: number;
  totalUsers: number;
  activeBots: number;
  revenueSeries: TimeSeriesPoint[];
  ordersSeries: TimeSeriesPoint[];
  usageSeries: TimeSeriesPoint[];
  trends: {
    revenue: number;
    orders: number;
    users: number;
    activeBots: number;
  };
  chartSources: {
    revenue: ChartSource;
    orders: ChartSource;
    botUsage: ChartSource;
  };
  generatedAt: string;
};

const WINDOW_DAYS = 30;
const LONG_FALLBACK_DAYS = 180;
const OVERVIEW_CACHE_TTL_MS = 60 * 1000;
const SUCCESS_PAYMENT_STATUSES = new Set(['paid', 'confirmed', 'completed']);
const SUCCESS_ORDER_STATUSES = new Set(['confirmed', 'completed', 'success']);

type OverviewCacheEntry = {
  data: OverviewData;
  expiresAt: number;
};

let overviewCache: OverviewCacheEntry | null = null;
let pendingOverviewRequest: Promise<OverviewData> | null = null;

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function sumAmount(rows: Array<{ total_amount: number | null }>): number {
  return rows.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
}

function countRows(rows: Array<{ created_at: string }>): number {
  return rows.length;
}

function calculateTrend(current: number, previous: number): number {
  if (previous <= 0) {
    return current > 0 ? 100 : 0;
  }

  return ((current - previous) / previous) * 100;
}

function startOfDay(date: Date): Date {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
}

function getDayKeys(days: number, now = new Date()): string[] {
  return Array.from({ length: days }, (_, i) => {
    const date = startOfDay(now);
    date.setDate(date.getDate() - (days - 1 - i));
    return toDateKey(date);
  });
}

function toTimestamp(value: string): number {
  return new Date(value).getTime();
}

function isSuccessfulRevenueOrder(order: Pick<OrderRow, 'payment_status' | 'status'>): boolean {
  const paymentStatus = String(order.payment_status || '').toLowerCase();
  const orderStatus = String(order.status || '').toLowerCase();

  return SUCCESS_PAYMENT_STATUSES.has(paymentStatus) || SUCCESS_ORDER_STATUSES.has(orderStatus);
}

function aggregateOrderSeries(
  rows: OrderRow[],
  dayKeys: string[],
  filter: (row: OrderRow) => boolean,
  valueSelector: (row: OrderRow) => number
): TimeSeriesPoint[] {
  const groupedData: Record<string, number> = Object.fromEntries(dayKeys.map(key => [key, 0]));

  rows.forEach(row => {
    if (!filter(row)) return;
    const key = toDateKey(new Date(row.created_at));
    if (groupedData[key] === undefined) return;
    groupedData[key] += valueSelector(row);
  });

  return dayKeys.map(key => ({ x: key, y: groupedData[key] || 0 }));
}

function aggregateBotUsageSeries(rows: BotUsageRow[], dayKeys: string[]): TimeSeriesPoint[] {
  const groupedData: Record<string, number> = Object.fromEntries(dayKeys.map(key => [key, 0]));

  rows.forEach(row => {
    const key = row.date;
    if (groupedData[key] === undefined) return;
    groupedData[key] += Number(row.count || 0);
  });

  return dayKeys.map(key => ({ x: key, y: groupedData[key] || 0 }));
}

function aggregateDailyStatsSeries(
  rows: DailyStatsRow[],
  dayKeys: string[],
  valueSelector: (row: DailyStatsRow) => number
): TimeSeriesPoint[] {
  const groupedData: Record<string, number> = Object.fromEntries(dayKeys.map(key => [key, 0]));

  rows.forEach(row => {
    const key = row.date;
    if (groupedData[key] === undefined) return;
    groupedData[key] += valueSelector(row);
  });

  return dayKeys.map(key => ({ x: key, y: groupedData[key] || 0 }));
}

function hasNonZeroPoint(series: TimeSeriesPoint[]): boolean {
  return series.some(point => point.y > 0);
}

function sumSeries(points: TimeSeriesPoint[]): number {
  return points.reduce((sum, point) => sum + Number(point.y || 0), 0);
}

function calculateSeriesTrend(points: TimeSeriesPoint[]): number {
  if (points.length < 2) return 0;

  const splitIndex = Math.floor(points.length / 2);
  const previous = sumSeries(points.slice(0, splitIndex));
  const current = sumSeries(points.slice(splitIndex));
  return calculateTrend(current, previous);
}

function compressSeriesToPoints(series: TimeSeriesPoint[], targetPoints: number): TimeSeriesPoint[] {
  if (series.length <= targetPoints || targetPoints <= 0) {
    return series;
  }

  const bucketSize = Math.ceil(series.length / targetPoints);
  const compressed: TimeSeriesPoint[] = [];

  for (let i = 0; i < series.length; i += bucketSize) {
    const chunk = series.slice(i, i + bucketSize);
    if (chunk.length === 0) continue;

    compressed.push({
      x: chunk[chunk.length - 1].x,
      y: chunk.reduce((sum, item) => sum + item.y, 0)
    });
  }

  return compressed.slice(-targetPoints);
}

async function getTotalRevenueFallback(): Promise<number> {
  const supabase = createServiceRoleSupabase();
  const pageSize = 2000;
  let offset = 0;
  let totalRevenue = 0;

  while (true) {
    const { data, error } = await supabase
      .from('orders')
      .select('total_amount')
      .eq('payment_status', 'paid')
      .range(offset, offset + pageSize - 1);

    if (error || !data || data.length === 0) {
      break;
    }

    totalRevenue += data.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);

    if (data.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return totalRevenue;
}

async function getOverview(): Promise<OverviewData> {
  const supabase = createServiceRoleSupabase();
  const now = new Date();
  const currentWindowStart = startOfDay(now);
  currentWindowStart.setDate(currentWindowStart.getDate() - (WINDOW_DAYS - 1));

  const previousWindowStart = new Date(currentWindowStart);
  previousWindowStart.setDate(previousWindowStart.getDate() - WINDOW_DAYS);
  const longWindowStart = new Date(currentWindowStart);
  longWindowStart.setDate(longWindowStart.getDate() - (LONG_FALLBACK_DAYS - 1));

  const currentWindowStartTs = currentWindowStart.getTime();
  const previousWindowStartTs = previousWindowStart.getTime();
  const currentWindowStartIso = currentWindowStart.toISOString();
  const previousWindowStartIso = previousWindowStart.toISOString();
  const longWindowStartIso = longWindowStart.toISOString();
  const previousWindowStartDate = toDateKey(previousWindowStart);
  const longWindowStartDate = toDateKey(longWindowStart);
  const dayKeys = getDayKeys(WINDOW_DAYS, now);
  const previousWindowEnd = new Date(currentWindowStart);
  previousWindowEnd.setDate(previousWindowEnd.getDate() - 1);
  const previousDayKeys = getDayKeys(WINDOW_DAYS, previousWindowEnd);
  const longDayKeys = getDayKeys(LONG_FALLBACK_DAYS, now);

  const [ordersRes, usersRes, activeBotsRes, ordersWindowRes, longOrdersRes, botUsageWindowRes, dailyStatsWindowRes, newUsersCurrentRes, newUsersPrevRes, activeBotsPrevRes, totalRevenue] = await Promise.all([
    supabase.from('orders').select('*', { count: 'exact', head: true }),
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase.from('bots').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('orders').select('total_amount, created_at, payment_status, status').gte('created_at', previousWindowStartIso).order('created_at', { ascending: true }),
    supabase.from('orders').select('total_amount, created_at, payment_status, status').gte('created_at', longWindowStartIso).order('created_at', { ascending: true }),
    supabase.from('bot_usage').select('date, count').eq('usage_type', 'order_processed').gte('date', previousWindowStartDate).order('date', { ascending: true }),
    supabase
      .from('daily_stats')
      .select('date, revenue, orders_count')
      .gte('date', longWindowStartDate)
      .order('date', { ascending: true }),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).gte('created_at', currentWindowStartIso),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).gte('created_at', previousWindowStartIso).lt('created_at', currentWindowStartIso),
    supabase.from('bots').select('*', { count: 'exact', head: true }).eq('status', 'active').lt('created_at', currentWindowStartIso),
    getTotalRevenueFallback()
  ]);

  const ordersWindow = (ordersWindowRes.data || []) as OrderRow[];
  const longOrdersRows = (longOrdersRes.data || []) as OrderRow[];
  const botUsageWindow = (botUsageWindowRes.data || []) as BotUsageRow[];
  const dailyStatsWindow = (dailyStatsWindowRes.data || []) as DailyStatsRow[];

  const currentOrdersRows = ordersWindow.filter(row => {
    const timestamp = toTimestamp(row.created_at);
    return timestamp >= currentWindowStartTs;
  });

  const previousOrdersRows = ordersWindow.filter(row => {
    const timestamp = toTimestamp(row.created_at);
    return timestamp >= previousWindowStartTs && timestamp < currentWindowStartTs;
  });

  const currentRevenueRows = currentOrdersRows.filter(isSuccessfulRevenueOrder);
  const previousRevenueRows = previousOrdersRows.filter(isSuccessfulRevenueOrder);

  const orderBasedRevenueSeries = aggregateOrderSeries(currentOrdersRows, dayKeys, isSuccessfulRevenueOrder, row => Number(row.total_amount || 0));
  const orderBasedOrdersSeries = aggregateOrderSeries(currentOrdersRows, dayKeys, () => true, () => 1);
  const fallbackRevenueSeries = aggregateDailyStatsSeries(dailyStatsWindow, dayKeys, row => Number(row.revenue || 0));
  const fallbackOrdersSeries = aggregateDailyStatsSeries(dailyStatsWindow, dayKeys, row => Number(row.orders_count || 0));
  const previousFallbackRevenueSeries = aggregateDailyStatsSeries(dailyStatsWindow, previousDayKeys, row => Number(row.revenue || 0));
  const previousFallbackOrdersSeries = aggregateDailyStatsSeries(dailyStatsWindow, previousDayKeys, row => Number(row.orders_count || 0));
  const longRevenueSeries = compressSeriesToPoints(
    aggregateOrderSeries(longOrdersRows, longDayKeys, isSuccessfulRevenueOrder, row => Number(row.total_amount || 0)),
    WINDOW_DAYS
  );
  const longOrdersSeries = compressSeriesToPoints(
    aggregateOrderSeries(longOrdersRows, longDayKeys, () => true, () => 1),
    WINDOW_DAYS
  );

  let revenueSeries = orderBasedRevenueSeries;
  let revenueSource: ChartSource = hasNonZeroPoint(orderBasedRevenueSeries) ? 'orders_30d' : 'no_data';
  if (!hasNonZeroPoint(revenueSeries) && hasNonZeroPoint(fallbackRevenueSeries)) {
    revenueSeries = fallbackRevenueSeries;
    revenueSource = 'daily_stats_30d';
  }
  if (!hasNonZeroPoint(revenueSeries) && hasNonZeroPoint(longRevenueSeries)) {
    revenueSeries = longRevenueSeries;
    revenueSource = 'orders_180d';
  }

  let ordersSeries = orderBasedOrdersSeries;
  let ordersSource: ChartSource = hasNonZeroPoint(orderBasedOrdersSeries) ? 'orders_30d' : 'no_data';
  if (!hasNonZeroPoint(ordersSeries) && hasNonZeroPoint(fallbackOrdersSeries)) {
    ordersSeries = fallbackOrdersSeries;
    ordersSource = 'daily_stats_30d';
  }
  if (!hasNonZeroPoint(ordersSeries) && hasNonZeroPoint(longOrdersSeries)) {
    ordersSeries = longOrdersSeries;
    ordersSource = 'orders_180d';
  }

  const usageSeries = aggregateBotUsageSeries(botUsageWindow, dayKeys);
  const botUsageSource: ChartSource = hasNonZeroPoint(usageSeries) ? 'bot_usage_30d' : 'no_data';

  let revenueTrend = calculateTrend(sumAmount(currentRevenueRows), sumAmount(previousRevenueRows));
  if (revenueSource === 'daily_stats_30d') {
    revenueTrend = calculateTrend(sumSeries(revenueSeries), sumSeries(previousFallbackRevenueSeries));
  } else if (revenueSource === 'orders_180d') {
    revenueTrend = calculateSeriesTrend(revenueSeries);
  } else if (revenueSource === 'no_data') {
    revenueTrend = 0;
  }

  let ordersTrend = calculateTrend(countRows(currentOrdersRows), countRows(previousOrdersRows));
  if (ordersSource === 'daily_stats_30d') {
    ordersTrend = calculateTrend(sumSeries(ordersSeries), sumSeries(previousFallbackOrdersSeries));
  } else if (ordersSource === 'orders_180d') {
    ordersTrend = calculateSeriesTrend(ordersSeries);
  } else if (ordersSource === 'no_data') {
    ordersTrend = 0;
  }

  const currentUsers = newUsersCurrentRes.count || 0;
  const previousUsers = newUsersPrevRes.count || 0;

  const currentActiveBots = activeBotsRes.count || 0;
  const previousActiveBots = activeBotsPrevRes.count || 0;

  return {
    totalRevenue,
    totalOrders: ordersRes.count || 0,
    totalUsers: usersRes.count || 0,
    activeBots: activeBotsRes.count || 0,
    revenueSeries,
    ordersSeries,
    usageSeries,
    trends: {
      revenue: revenueTrend,
      orders: ordersTrend,
      users: calculateTrend(currentUsers, previousUsers),
      activeBots: calculateTrend(currentActiveBots, previousActiveBots)
    },
    chartSources: {
      revenue: revenueSource,
      orders: ordersSource,
      botUsage: botUsageSource
    },
    generatedAt: now.toLocaleString('id-ID', { hour12: false })
  };
}

async function getOverviewCached(): Promise<OverviewData> {
  const now = Date.now();

  if (overviewCache && overviewCache.expiresAt > now) {
    return overviewCache.data;
  }

  if (pendingOverviewRequest) {
    return pendingOverviewRequest;
  }

  const request = (async () => {
    const data = await getOverview();
    overviewCache = {
      data,
      expiresAt: Date.now() + OVERVIEW_CACHE_TTL_MS,
    };
    return data;
  })();

  pendingOverviewRequest = request;

  try {
    return await request;
  } finally {
    pendingOverviewRequest = null;
  }
}

export default async function SuperAdminOverviewPage() {
  const data = await getOverviewCached();

  const formatTrend = (trend: number) => {
    const sign = trend > 0 ? '+' : '';
    return `${sign}${trend.toFixed(1)}%`;
  };

  const trendClass = (trend: number) => {
    if (trend < 0) return 'text-rose-400';
    if (trend > 0) return 'text-emerald-400';
    return 'text-slate-400';
  };

  const cards = [
    { title: 'Total Revenue', value: `Rp ${data.totalRevenue.toLocaleString('id-ID')}`, trend: data.trends.revenue },
    { title: 'Total Orders', value: data.totalOrders.toLocaleString('id-ID'), trend: data.trends.orders },
    { title: 'Total Users', value: data.totalUsers.toLocaleString('id-ID'), trend: data.trends.users },
    { title: 'Active Bots', value: data.activeBots.toLocaleString('id-ID'), trend: data.trends.activeBots }
  ];
  const icons = [DollarSign, Package, Users, Bot];

  return (
    <SuperAdminGuard>
      <div className="space-y-6 sm:space-y-8">
        
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {cards.map((c, i) => {
            const Icon = icons[i];
            return (
              <div key={i} className="group relative overflow-hidden rounded-2xl p-4 sm:p-6 text-white shadow-xl bg-gradient-to-br from-slate-800/80 to-slate-900/80 border border-slate-700/50 backdrop-blur-sm hover:border-slate-600/50 transition-all duration-300 hover:scale-105">
                
                <div className="absolute inset-0 bg-gradient-to-br from-blue-500/5 to-purple-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <div className="p-2 sm:p-3 rounded-xl bg-gradient-to-br from-blue-500/20 to-purple-500/20 border border-blue-500/30">{Icon && <Icon className="w-5 h-5 sm:w-7 sm:h-7" />}</div>
                  <div className="text-xs text-slate-400 bg-slate-800/50 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full">Updated {data.generatedAt}</div>
                </div>

                
                <div className="relative z-10">
                  <div className="text-xs sm:text-sm text-slate-400 mb-1 sm:mb-2 font-medium">{c.title}</div>
                  <div className="text-lg sm:text-2xl font-bold text-white mb-1">{c.value}</div>
                  <div className={`text-xs flex items-center ${trendClass(c.trend)}`}>
                    <span className="hidden sm:inline">{formatTrend(c.trend)} vs 30 hari sebelumnya</span>
                    <span className="sm:hidden">{formatTrend(c.trend)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-white mb-1">Analytics Overview</h2>
              <p className="text-slate-400">Performance metrics for the last {WINDOW_DAYS} days</p>
            </div>
            <div className="flex items-center space-x-2">
              <Link href="/api/super-admin/export" className="px-4 py-2 bg-slate-800/50 text-slate-300 rounded-lg text-sm border border-slate-700/50 hover:bg-slate-700/50 transition-colors">
                Export Data
              </Link>
              <Link href="/super-admin/transactions" className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors">
                View Details
              </Link>
            </div>
          </div>

          <div className="rounded-2xl p-6 bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm">
            <OverviewCharts
              revenue={data.revenueSeries}
              orders={data.ordersSeries}
              botUsage={data.usageSeries}
              chartSources={data.chartSources}
            />
          </div>
        </div>
      </div>
    </SuperAdminGuard>
  );
}
