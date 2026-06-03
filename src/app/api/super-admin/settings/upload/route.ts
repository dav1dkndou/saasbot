import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';
import { initializeStorageBucket, uploadToStorage, deleteFromStorage, validateImageFile, generateSystemFilename, extractStoragePath } from '@/lib/storage-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ExistingSettingRow = {
  setting_value: string | null;
};

const nowIso = (): string => new Date().toISOString();

export async function POST(request: NextRequest) {
  try {
    const { user } = await assertSuperAdmin(request);

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const setting_key = formData.get('setting_key') as string;
    const setting_type = (formData.get('setting_type') as string) || 'image';

    if (!file) {
      return NextResponse.json(
        {
          success: false,
          error: 'No file provided'
        },
        { status: 400 }
      );
    }

    if (!setting_key) {
      return NextResponse.json(
        {
          success: false,
          error: 'setting_key is required'
        },
        { status: 400 }
      );
    }

    const validation = validateImageFile(file);
    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const allowedTypes = getAllowedFileTypes(setting_key);
    const fileExtension = file.name.split('.').pop()?.toLowerCase();

    if (!fileExtension || !allowedTypes.includes(fileExtension)) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid file type. Allowed types for ${setting_key}: ${allowedTypes.join(', ')}`
        },
        { status: 400 }
      );
    }

    await initializeStorageBucket();

    const fileName = generateSystemFilename(setting_key, file.name);

    const { url: publicUrl, path: storagePath } = await uploadToStorage(file, 'system', fileName);

    const supabase = createServiceRoleSupabase();
    const existingSettingCache = new Map<string, ExistingSettingRow | null>();

    const getExistingSetting = async (settingKey: string): Promise<ExistingSettingRow | null> => {
      if (existingSettingCache.has(settingKey)) {
        return existingSettingCache.get(settingKey) || null;
      }

      const { data } = await supabase
        .from('system_settings')
        .select('setting_value')
        .eq('setting_key', settingKey)
        .single();

      const row = (data || null) as ExistingSettingRow | null;
      existingSettingCache.set(settingKey, row);
      return row;
    };

    const existingSetting = await getExistingSetting(setting_key);

    const { error: updateError } = await supabase.from('system_settings').upsert(
      {
        setting_key,
        setting_value: publicUrl,
        setting_type,
        updated_at: nowIso()
      },
      {
        onConflict: 'setting_key'
      }
    );

    existingSettingCache.set(setting_key, { setting_value: publicUrl });

    if (existingSetting?.setting_value) {
      const oldStoragePath = extractStoragePath(existingSetting.setting_value);
      if (oldStoragePath) {
        try {
          await deleteFromStorage(oldStoragePath);
          logger.dev('Deleted old system file from storage');
        } catch (error) {
          logger.warn('Could not delete old system file:', error);
        }
      }
    }

    if (updateError) {
      logger.error(' Error updating setting in database:', updateError);
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to update setting in database',
          details: updateError.message
        },
        { status: 500 }
      );
    }

    const activityLogger = new ActivityLogger(request);
    await activityLogger.log({
      user_id: user.id,
      action: ActivityTypes.SYSTEM_SETTINGS_UPDATE,
      resource_type: ResourceTypes.SYSTEM,
      description: `Updated system setting: ${setting_key}`,
      metadata: {
        setting_key,
        file_name: fileName,
        file_size: file.size,
        file_type: file.type,
        action: 'file_upload'
      }
    });

    return NextResponse.json({
      success: true,
      message: 'File uploaded successfully',
      data: {
        setting_key,
        file_url: publicUrl,
        file_name: fileName,
        file_size: file.size,
        file_type: file.type,
        storage_path: storagePath
      }
    });
  } catch (error) {
    logger.error(' Error in POST /api/super-admin/settings/upload:', error);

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
        error: 'Failed to upload file',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

function getAllowedFileTypes(settingKey: string): string[] {
  const typeMap: Record<string, string[]> = {
    navbar_logo: ['png', 'jpg', 'jpeg', 'svg', 'webp'],
    sidebar_logo: ['png', 'jpg', 'jpeg', 'svg', 'webp'],
    favicon: ['ico', 'png'],
    default: ['png', 'jpg', 'jpeg', 'svg', 'webp', 'ico']
  };

  return typeMap[settingKey] || typeMap.default;
}

export async function GET(request: NextRequest) {
  try {
    await assertSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const setting_key = searchParams.get('setting_key');

    const allowedTypes = setting_key ? getAllowedFileTypes(setting_key) : [];
    const maxSize = 5 * 1024 * 1024;

    return NextResponse.json({
      success: true,
      data: {
        max_file_size: maxSize,
        max_file_size_mb: 5,
        allowed_types: allowedTypes,
        storage_type: 'supabase',
        storage_bucket: 'app-images',
        supported_settings: [
          {
            key: 'navbar_logo',
            description: 'Logo untuk navbar',
            allowed_types: ['png', 'jpg', 'jpeg', 'svg', 'webp'],
            recommended_size: '200x50px'
          },
          {
            key: 'sidebar_logo',
            description: 'Logo untuk sidebar',
            allowed_types: ['png', 'jpg', 'jpeg', 'svg', 'webp'],
            recommended_size: '150x40px'
          },
          {
            key: 'favicon',
            description: 'Favicon website',
            allowed_types: ['ico', 'png'],
            recommended_size: '32x32px atau 16x16px'
          }
        ]
      }
    });
  } catch (error) {
    logger.error(' Error in GET /api/super-admin/settings/upload:', error);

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
        error: 'Failed to get upload info',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
