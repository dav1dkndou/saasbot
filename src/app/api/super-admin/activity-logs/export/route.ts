import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils';

export const dynamic = 'force-dynamic';

type CsvValue = string | number | null | undefined;

type ActivityLogRow = {
  created_at: string;
  action: string;
  profiles?: { email?: string | null; full_name?: string | null } | null;
  resource_type?: string | null;
  resource_id?: string | null;
  description?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
};

type SafeResponseFactory = (content: string, options: {
  filename: string;
  contentType: string;
  disableCompression: boolean;
}) => Response;

let createSafeResponseCache: Promise<SafeResponseFactory> | null = null;

const getCreateSafeResponse = async (): Promise<SafeResponseFactory> => {
  if (!createSafeResponseCache) {
    createSafeResponseCache = import('@/lib/compression-utils').then((mod) => mod.createSafeResponse);
  }
  return createSafeResponseCache;
};

const csvHeaders = [
  'Timestamp',
  'Action',
  'User Email',
  'User Name',
  'Resource Type',
  'Resource ID',
  'Description',
  'IP Address',
  'User Agent'
];

const toCsvString = (value: CsvValue): string => {
  const stringValue = value == null ? '' : String(value);
  if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
};

const buildCsvRow = (log: ActivityLogRow): string[] => {
  return [
    new Date(log.created_at).toISOString(),
    log.action,
    log.profiles?.email || '',
    log.profiles?.full_name || '',
    log.resource_type || '',
    log.resource_id || '',
    log.description || '',
    log.ip_address || '',
    log.user_agent || ''
  ];
};

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase, session } = await assertSuperAdmin(request);
    const { searchParams } = new URL(request.url);

    const action = searchParams.get('action');
    const resourceType = searchParams.get('resource_type');
    const userId = searchParams.get('user_id');
    const dateFrom = searchParams.get('date_from');
    const dateTo = searchParams.get('date_to');
    const search = searchParams.get('search');

    let query = supabase.from('activity_logs').select(`
        *,
        profiles!activity_logs_user_id_fkey (
          id,
          email,
          full_name
        )
      `);

    if (action) {
      query = query.eq('action', action);
    }

    if (resourceType) {
      query = query.eq('resource_type', resourceType);
    }

    if (userId) {
      query = query.eq('user_id', userId);
    }

    if (dateFrom) {
      query = query.gte('created_at', dateFrom);
    }

    if (dateTo) {
      query = query.lte('created_at', dateTo);
    }

    if (search) {
      query = query.or(`
        action.ilike.%${search}%,
        description.ilike.%${search}%,
        profiles.email.ilike.%${search}%,
        profiles.full_name.ilike.%${search}%
      `);
    }

    const { data: logs, error } = await query.order('created_at', { ascending: false }).limit(10000);

    if (error) {
      logger.error(' Error fetching activity logs for export:', error);
      return NextResponse.json(
        {
          error: 'Failed to fetch activity logs for export',
          details: error.message
        },
        { status: 500 }
      );
    }

    const safeLogs = (logs || []) as ActivityLogRow[];
    const csvRows = safeLogs.map((log) => buildCsvRow(log));
    const csvContent = [
      csvHeaders.join(','),
      ...csvRows.map((row) => row.map((value) => toCsvString(value)).join(','))
    ].join('\n');

    await supabase.from('activity_logs').insert({
      user_id: session.userId,
      action: 'activity_logs.export',
      resource_type: 'system',
      description: `Exported ${safeLogs.length} activity logs`,
      metadata: {
        export_count: safeLogs.length,
        filters: {
          action,
          resource_type: resourceType,
          user_id: userId,
          date_from: dateFrom,
          date_to: dateTo,
          search
        }
      }
    });

    const fileName = `activity-logs-${new Date().toISOString().split('T')[0]}.csv`;
    const createSafeResponse = await getCreateSafeResponse();

    return createSafeResponse(csvContent, {
      filename: fileName,
      contentType: 'text/csv; charset=utf-8',
      disableCompression: true
    });
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    logger.error(' Activity logs export API error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error'
      },
      { status: 500 }
    );
  }
}
