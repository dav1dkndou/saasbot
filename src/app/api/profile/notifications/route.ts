import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type NotificationSettings = {
  email_notifications: boolean;
  push_notifications: boolean;
  marketing_emails: boolean;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const SETTINGS_CACHE_TTL_MS = 30_000;
const settingsCache = new Map<string, CacheEntry<NotificationSettings>>();
const inFlight = new Map<string, Promise<unknown>>();

const DEFAULT_SETTINGS: NotificationSettings = {
  email_notifications: true,
  push_notifications: true,
  marketing_emails: false,
};

const getCachedSettings = (userId: string): NotificationSettings | null => {
  const entry = settingsCache.get(userId);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      settingsCache.delete(userId);
    }
    return null;
  }
  return entry.data;
};

const setCachedSettings = (userId: string, settings: NotificationSettings): void => {
  settingsCache.set(userId, {
    data: settings,
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
  });
};

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlight.get(key);
  if (current) {
    return current as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending as Promise<unknown>);
  return pending;
};

const isNotificationSettings = (value: unknown): value is NotificationSettings => {
  const v = value as NotificationSettings;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.email_notifications === 'boolean' &&
    typeof v.push_notifications === 'boolean' &&
    typeof v.marketing_emails === 'boolean'
  );
};

const getUserSettingsCached = async (
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  userId: string,
  forceRefresh = false,
): Promise<{ profileId: string; settings: NotificationSettings } | null> => {
  if (!forceRefresh) {
    const cached = getCachedSettings(userId);
    if (cached) {
      const { data: profile } = await supabase.from('profiles').select('id').eq('user_id', userId).single();
      if (profile?.id) {
        return { profileId: profile.id, settings: cached };
      }
    }
  }

  return withInFlight(`notification-settings:${userId}`, async () => {
    if (!forceRefresh) {
      const cached = getCachedSettings(userId);
      if (cached) {
        const { data: profile } = await supabase.from('profiles').select('id').eq('user_id', userId).single();
        if (profile?.id) {
          return { profileId: profile.id, settings: cached };
        }
      }
    }

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('id, notification_settings')
      .eq('user_id', userId)
      .single();

    if (error || !profile) {
      return null;
    }

    const settings = isNotificationSettings(profile.notification_settings)
      ? profile.notification_settings
      : DEFAULT_SETTINGS;

    setCachedSettings(userId, settings);

    return {
      profileId: profile.id,
      settings,
    };
  });
};

export async function GET(_request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const profileWithSettings = await getUserSettingsCached(supabase, user.id);
    if (!profileWithSettings) {
      return NextResponse.json({ success: false, error: 'Failed to fetch profile' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      settings: profileWithSettings.settings,
    });
  } catch (error) {
    logger.error('Error in notification settings GET API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await request.json()) as Partial<NotificationSettings>;
    const emailNotifications = body.email_notifications;
    const pushNotifications = body.push_notifications;
    const marketingEmails = body.marketing_emails;

    if (
      typeof emailNotifications !== 'boolean' ||
      typeof pushNotifications !== 'boolean' ||
      typeof marketingEmails !== 'boolean'
    ) {
      return NextResponse.json({ success: false, error: 'Invalid notification settings' }, { status: 400 });
    }

    const notificationSettings: NotificationSettings = {
      email_notifications: emailNotifications,
      push_notifications: pushNotifications,
      marketing_emails: marketingEmails,
    };

    const { data: updatedProfile, error: updateError } = await supabase
      .from('profiles')
      .update({
        notification_settings: notificationSettings,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (updateError || !updatedProfile) {
      logger.error('Error updating notification settings:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to update notification settings' }, { status: 500 });
    }

    setCachedSettings(user.id, notificationSettings);

    const activityLogger = new ActivityLogger(request);
    await activityLogger.log({
      user_id: updatedProfile.id,
      action: ActivityTypes.PROFILE_UPDATE,
      resource_type: ResourceTypes.USER,
      description: 'Updated notification preferences',
      metadata: {
        notification_settings: notificationSettings,
      },
    });

    return NextResponse.json({
      success: true,
      settings: notificationSettings,
      message: 'Notification settings updated successfully',
    });
  } catch (error) {
    logger.error('Error in notification settings PUT API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
