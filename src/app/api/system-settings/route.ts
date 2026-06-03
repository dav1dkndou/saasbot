import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { serverCache } from '@/lib/server-cache';
import { CACHE_TTL } from '@/lib/cache-keys';
import { withErrorHandler, successResponse, parseQueryParams } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CACHE_KEY = 'system-settings';

type SettingType = 'json' | 'boolean' | string;

type SystemSettingRow = {
  setting_key: string;
  setting_value: string | null;
  setting_type: SettingType;
};

type ParsedSettingValue = string | boolean | null | Record<string, unknown>;

type SystemSettingsObject = Record<
  string,
  {
    value: ParsedSettingValue;
    type: SettingType;
  }
>;

function parseSettingValue(settingType: SettingType, settingValue: string | null): ParsedSettingValue {
  if (settingType === 'json' && settingValue) {
    try {
      const parsed = JSON.parse(settingValue) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return settingValue;
    } catch {
      return settingValue;
    }
  }

  if (settingType === 'boolean') {
    return settingValue === 'true';
  }

  return settingValue;
}

function transformSettings(rows: SystemSettingRow[]): SystemSettingsObject {
  return rows.reduce<SystemSettingsObject>((acc, row) => {
    acc[row.setting_key] = {
      value: parseSettingValue(row.setting_type, row.setting_value),
      type: row.setting_type
    };
    return acc;
  }, {});
}

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(request.url);
  const forceRefresh = params.refresh === 'true';

  const settingsObject = await serverCache.getOrSet(
    CACHE_KEY,
    async () => {
      const supabase = createServiceRoleSupabase();

      const { data: settings, error } = await supabase
        .from('system_settings')
        .select('setting_key, setting_value, setting_type')
        .order('setting_key');

      if (error) {
        throw new Error(error.message);
      }

      const rows = (settings ?? []) as SystemSettingRow[];
      logger.dev('Fetched system settings from database:', rows.length);
      return transformSettings(rows);
    },
    { ttl: CACHE_TTL.SYSTEM_SETTINGS, forceRefresh }
  );

  return successResponse({ data: settingsObject });
});
