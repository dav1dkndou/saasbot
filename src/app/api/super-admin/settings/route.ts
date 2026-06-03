import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type SystemSettingRow = {
  setting_key: string;
  setting_value: string | null;
  setting_type: string | null;
  description: string | null;
  updated_at: string | null;
};

type SettingsMap = Record<string, {
  value: unknown;
  type: string | null;
  description: string | null;
  updated_at: string | null;
}>;

type CachedSettings = {
  data: SettingsMap;
  raw: SystemSettingRow[];
  expiresAt: number;
};

type ProcessedValue = {
  processedValue: string;
  settingType: string;
};

const SETTINGS_CACHE_TTL_MS = 30 * 1000;
let settingsCache: CachedSettings | null = null;

const nowIso = (): string => new Date().toISOString();

const processSettingValue = (value: unknown, requestedType?: string | null): ProcessedValue => {
  if (requestedType === 'json' && typeof value === 'object' && value !== null) {
    return { processedValue: JSON.stringify(value), settingType: 'json' };
  }

  if (requestedType === 'boolean') {
    return { processedValue: Boolean(value).toString(), settingType: 'boolean' };
  }

  if (typeof value === 'object' && value !== null) {
    return { processedValue: JSON.stringify(value), settingType: 'json' };
  }

  if (typeof value === 'boolean') {
    return { processedValue: value.toString(), settingType: 'boolean' };
  }

  return { processedValue: String(value), settingType: requestedType || 'text' };
};

const parseSettingValue = (setting: SystemSettingRow): unknown => {
  let value: unknown = setting.setting_value;

  if (setting.setting_type === 'json' && value) {
    try {
      value = JSON.parse(String(value));
    } catch (e) {
      logger.warn(`Failed to parse JSON for ${setting.setting_key}:`, e);
    }
  }

  if (setting.setting_type === 'boolean') {
    value = value === 'true';
  }

  return value;
};

const invalidateSettingsCache = (): void => {
  settingsCache = null;
};

export async function GET(request: NextRequest) {
  try {
    logger.dev('Settings GET endpoint called');

    const { user } = await assertSuperAdmin(request);

    logger.dev('Settings GET: Auth successful for user:', user.email);

    const now = Date.now();
    if (settingsCache && settingsCache.expiresAt > now) {
      return NextResponse.json({
        success: true,
        data: settingsCache.data,
        raw: settingsCache.raw
      });
    }

    const supabase = createServiceRoleSupabase();

    const { data: settings, error } = await supabase.from('system_settings').select('*').order('setting_key');

    if (error) {
      logger.error(' Error fetching system settings:', error);
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to fetch system settings',
          details: error.message
        },
        { status: 500 }
      );
    }

    const safeSettings = (settings || []) as SystemSettingRow[];

    const settingsObject = safeSettings.reduce<SettingsMap>(
      (acc, setting) => {
        const value = parseSettingValue(setting);

        acc[setting.setting_key] = {
          value,
          type: setting.setting_type,
          description: setting.description,
          updated_at: setting.updated_at
        };

        return acc;
      },
      {}
    );

    settingsCache = {
      data: settingsObject,
      raw: safeSettings,
      expiresAt: now + SETTINGS_CACHE_TTL_MS
    };

    return NextResponse.json({
      success: true,
      data: settingsObject,
      raw: safeSettings
    });
  } catch (error) {
    logger.error(' Error in GET /api/super-admin/settings:', error);

    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized'
        },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await assertSuperAdmin(request);

    const body = (await request.json()) as { settings?: Record<string, unknown> };
    const { settings } = body;

    if (!settings || typeof settings !== 'object') {
      return NextResponse.json(
        {
          success: false,
          error: 'Settings object is required'
        },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleSupabase();

    const updatePromises = Object.entries(settings).map(async ([key, value]) => {
      const { processedValue, settingType } = processSettingValue(value);

      logger.dev(`[Settings] Upserting ${key}:`, {
        original_value: value,
        processed_value: processedValue,
        type: settingType
      });

      const { error } = await supabase.from('system_settings').upsert(
        {
          setting_key: key,
          setting_value: processedValue,
          setting_type: settingType,
          updated_at: nowIso()
        },
        {
          onConflict: 'setting_key'
        }
      );

      if (error) {
        logger.error(` [Settings] Failed to update ${key}:`, error);
        throw new Error(`Failed to update ${key}: ${error.message}`);
      }

      logger.dev(`[Settings] Successfully saved ${key}`);
      return { key, success: true };
    });

    const results = await Promise.all(updatePromises);
    invalidateSettingsCache();

    await supabase.from('activity_logs').insert({
      user_id: user.id,
      action: 'system_settings_update',
      details: {
        updated_settings: Object.keys(settings),
        timestamp: nowIso()
      }
    });

    return NextResponse.json({
      success: true,
      message: 'System settings updated successfully',
      updated: results.length,
      details: results
    });
  } catch (error) {
    logger.error(' Error in POST /api/super-admin/settings:', error);

    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized'
        },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to update system settings',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { user } = await assertSuperAdmin(request);

    const body = (await request.json()) as {
      setting_key?: string;
      setting_value?: unknown;
      setting_type?: string;
    };
    const { setting_key, setting_value, setting_type } = body;

    if (!setting_key || setting_value === undefined) {
      return NextResponse.json(
        {
          success: false,
          error: 'setting_key and setting_value are required'
        },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleSupabase();

    const { processedValue, settingType } = processSettingValue(setting_value, setting_type);

    const { error } = await supabase.from('system_settings').upsert(
      {
        setting_key,
        setting_value: processedValue,
        setting_type: settingType,
        updated_at: nowIso()
      },
      {
        onConflict: 'setting_key'
      }
    );

    if (error) {
      logger.error(' Error updating setting:', error);
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to update setting',
          details: error.message
        },
        { status: 500 }
      );
    }

    invalidateSettingsCache();

    await supabase.from('activity_logs').insert({
      user_id: user.id,
      action: 'system_setting_update',
      details: {
        setting_key,
        timestamp: nowIso()
      }
    });

    return NextResponse.json({
      success: true,
      message: `Setting '${setting_key}' updated successfully`
    });
  } catch (error) {
    logger.error(' Error in PUT /api/super-admin/settings:', error);

    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized'
        },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to update setting',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
