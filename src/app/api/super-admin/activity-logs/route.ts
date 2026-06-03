import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils';

export const dynamic = 'force-dynamic';

let filtersCache: { actions: string[]; resourceTypes: string[]; expiresAt: number } | null = null;
const FILTERS_TTL_MS = 60 * 1000;

type SuperAdminContext = Awaited<ReturnType<typeof assertSuperAdmin>>;
type ActivityLogsSupabase = SuperAdminContext['supabaseSrv'];

const parsePositiveInt = (value: string | null, fallback: number): number => {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

async function getCachedFilters(
  supabase: ActivityLogsSupabase
): Promise<{ actions: string[]; resourceTypes: string[] }> {
  const now = Date.now();
  if (filtersCache && filtersCache.expiresAt > now) {
    return {
      actions: filtersCache.actions,
      resourceTypes: filtersCache.resourceTypes
    };
  }

  const [{ data: actionTypes }, { data: resourceTypes }] = await Promise.all([
    supabase.from('activity_logs').select('action').order('action'),
    supabase.from('activity_logs').select('resource_type').not('resource_type', 'is', null).order('resource_type')
  ]);

  const uniqueActions: string[] = Array.from(
    new Set<string>(
      (actionTypes ?? [])
        .map((item: { action?: string | null }) => item.action)
        .filter((value: string | null | undefined): value is string => typeof value === 'string' && value.length > 0)
    )
  );
  const uniqueResourceTypes: string[] = Array.from(
    new Set<string>(
      (resourceTypes ?? [])
        .map((item: { resource_type?: string | null }) => item.resource_type)
        .filter((value: string | null | undefined): value is string => typeof value === 'string' && value.length > 0)
    )
  );

  filtersCache = {
    actions: uniqueActions,
    resourceTypes: uniqueResourceTypes,
    expiresAt: now + FILTERS_TTL_MS
  };

  return {
    actions: uniqueActions,
    resourceTypes: uniqueResourceTypes
  };
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request);
    const { searchParams } = new URL(request.url);

    const page = parsePositiveInt(searchParams.get('page'), 1);
    const limit = parsePositiveInt(searchParams.get('limit'), 20);
    const offset = (page - 1) * limit;

    const action = searchParams.get('action');
    const resourceType = searchParams.get('resource_type');
    const userId = searchParams.get('user_id');
    const search = searchParams.get('search');

    let query = supabase.from('activity_logs').select(
      `
        *,
        profiles!activity_logs_user_id_fkey (
          id,
          email,
          full_name
        )
      `,
      { count: 'exact' }
    );

    if (action) {
      query = query.eq('action', action);
    }

    if (resourceType) {
      query = query.eq('resource_type', resourceType);
    }

    if (userId) {
      query = query.eq('user_id', userId);
    }

    if (search) {
      query = query.or(`action.ilike.%${search}%,description.ilike.%${search}%`);
    }

    const { data: logs, error, count } = await query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);

    if (error) throw error;

    const filters = await getCachedFilters(supabase);

    const totalPages = Math.ceil((count || 0) / limit);

    return NextResponse.json({
      success: true,
      data: {
        logs: logs || [],
        pagination: {
          page,
          limit,
          total: count || 0,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1
        },
        filters: {
          actions: filters.actions,
          resourceTypes: filters.resourceTypes
        }
      }
    });
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    logger.error(' Activity logs API error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request);
    const body = await request.json();
    const { type = 'overview' } = body;

    if (type === 'overview') {
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);

      const weekAgo = new Date(today);
      weekAgo.setDate(weekAgo.getDate() - 7);

      const monthAgo = new Date(today);
      monthAgo.setMonth(monthAgo.getMonth() - 1);

      const [{ count: todayCount }, { count: yesterdayCount }, { count: weekCount }, { count: monthCount }, { count: totalCount }] = await Promise.all([
        supabase.from('activity_logs').select('*', { count: 'exact', head: true }).gte('created_at', today.toISOString().split('T')[0]),

        supabase.from('activity_logs').select('*', { count: 'exact', head: true }).gte('created_at', yesterday.toISOString().split('T')[0]).lt('created_at', today.toISOString().split('T')[0]),

        supabase.from('activity_logs').select('*', { count: 'exact', head: true }).gte('created_at', weekAgo.toISOString()),

        supabase.from('activity_logs').select('*', { count: 'exact', head: true }).gte('created_at', monthAgo.toISOString()),

        supabase.from('activity_logs').select('*', { count: 'exact', head: true })
      ]);

      return NextResponse.json({
        success: true,
        data: {
          overview: {
            today: todayCount || 0,
            yesterday: yesterdayCount || 0,
            week: weekCount || 0,
            month: monthCount || 0,
            total: totalCount || 0
          }
        }
      });
    }

    return NextResponse.json({ success: false, error: 'Invalid stats type' }, { status: 400 });
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    logger.error(' Activity logs stats API error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
