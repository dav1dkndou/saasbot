import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils';

export const dynamic = 'force-dynamic';

type StatsPayload = {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  totalRevenue: number;
  totalBots: number;
  totalTransactions: number;
};

type StatsCache = {
  data: StatsPayload;
  expiresAt: number;
};

const STATS_CACHE_TTL_MS = 30 * 1000;
let statsCache: StatsCache | null = null;

export async function GET(request: NextRequest) {
  try {
    const now = Date.now();
    if (statsCache && statsCache.expiresAt > now) {
      return NextResponse.json({ success: true, data: statsCache.data });
    }

    const { supabaseSrv: supabase } = await assertSuperAdmin(request);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [{ count: totalUsers }, { count: activeUsers }, { count: totalBots }, { count: totalTransactions }, { count: newUsersToday }] = await Promise.all([
      supabase.from('profiles').select('*', { count: 'exact', head: true }),
      supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('subscription_status', 'active'),
      supabase.from('bots').select('*', { count: 'exact', head: true }),
      supabase.from('orders').select('*', { count: 'exact', head: true }),
      supabase.from('profiles').select('*', { count: 'exact', head: true }).gte('created_at', todayStart.toISOString())
    ]);

    const { data: paidOrders } = await supabase.from('orders').select('total_amount').eq('payment_status', 'paid');

    const totalRevenue = (paidOrders || []).reduce((sum, order) => sum + Number(order.total_amount || 0), 0);

    const payload: StatsPayload = {
      totalUsers: totalUsers || 0,
      activeUsers: activeUsers || 0,
      newUsersToday: newUsersToday || 0,
      totalRevenue,
      totalBots: totalBots || 0,
      totalTransactions: totalTransactions || 0
    };

    statsCache = {
      data: payload,
      expiresAt: now + STATS_CACHE_TTL_MS
    };

    return NextResponse.json({
      success: true,
      data: payload
    });
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    logger.error(' Stats API error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
