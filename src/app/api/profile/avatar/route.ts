import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';
import { initializeStorageBucket, uploadToStorage, deleteFromStorage, validateImageFile, generateAvatarFilename, extractStoragePath } from '@/lib/storage-utils';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ProfileRow = {
  id: string;
  avatar_url: string | null;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const PROFILE_CACHE_TTL_MS = 15_000;
const profileCache = new Map<string, CacheEntry<ProfileRow | null>>();
const inFlight = new Map<string, Promise<unknown>>();

const getCachedProfile = (userId: string): ProfileRow | null | undefined => {
  const entry = profileCache.get(userId);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    profileCache.delete(userId);
    return undefined;
  }
  return entry.data;
};

const setCachedProfile = (userId: string, data: ProfileRow | null): void => {
  profileCache.set(userId, {
    data,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
  });
};

const invalidateProfileCache = (userId: string): void => {
  profileCache.delete(userId);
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

const getUserProfileCached = async (
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  userId: string,
  forceRefresh = false,
): Promise<ProfileRow | null> => {
  if (!forceRefresh) {
    const cached = getCachedProfile(userId);
    if (cached !== undefined) {
      return cached;
    }
  }

  return withInFlight(`profile:${userId}`, async () => {
    if (!forceRefresh) {
      const cached = getCachedProfile(userId);
      if (cached !== undefined) {
        return cached;
      }
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, avatar_url')
      .eq('user_id', userId)
      .single();

    const profile = !error && data ? (data as ProfileRow) : null;
    setCachedProfile(userId, profile);
    return profile;
  });
};

const ensureStorageBucketInitialized = async (): Promise<void> => {
  await withInFlight('storage:init:avatars', async () => {
    await initializeStorageBucket();
    return true;
  });
};

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('avatar');

    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 });
    }

    const validation = validateImageFile(file);
    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const profile = await getUserProfileCached(supabase, user.id);
    if (!profile) {
      return NextResponse.json({ success: false, error: 'Profile not found' }, { status: 404 });
    }

    await ensureStorageBucketInitialized();

    const fileName = generateAvatarFilename(profile.id, file.name);
    const { url: publicUrl } = await uploadToStorage(file, 'avatars', fileName);

    if (profile.avatar_url) {
      const oldStoragePath = extractStoragePath(profile.avatar_url);
      if (oldStoragePath) {
        try {
          await deleteFromStorage(oldStoragePath);
        } catch (error) {
          logger.warn('Could not delete old avatar from storage:', error);
        }
      }
    }

    const { data: updatedProfile, error: updateError } = await supabase
      .from('profiles')
      .update({
        avatar_url: publicUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (updateError || !updatedProfile) {
      logger.error('Error updating profile avatar:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 });
    }

    invalidateProfileCache(user.id);

    const activityLogger = new ActivityLogger(request);
    await activityLogger.log({
      user_id: updatedProfile.id,
      action: ActivityTypes.PROFILE_AVATAR_UPDATE,
      resource_type: ResourceTypes.USER,
      description: 'Updated profile avatar',
      metadata: {
        file_name: fileName,
        file_size: file.size,
        file_type: file.type,
      },
    });

    return NextResponse.json({
      success: true,
      avatar_url: publicUrl,
      message: 'Avatar updated successfully',
    });
  } catch (error) {
    logger.error('Error in avatar upload API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const profile = await getUserProfileCached(supabase, user.id);
    if (!profile) {
      return NextResponse.json({ success: false, error: 'Profile not found' }, { status: 404 });
    }

    const { data: updatedProfile, error: updateError } = await supabase
      .from('profiles')
      .update({
        avatar_url: null,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (updateError || !updatedProfile) {
      logger.error('Error removing profile avatar:', updateError);
      return NextResponse.json({ success: false, error: 'Failed to remove avatar' }, { status: 500 });
    }

    if (profile.avatar_url) {
      const storagePath = extractStoragePath(profile.avatar_url);
      if (storagePath) {
        try {
          await deleteFromStorage(storagePath);
        } catch (error) {
          logger.warn('Could not delete avatar from storage:', error);
        }
      }
    }

    invalidateProfileCache(user.id);

    const activityLogger = new ActivityLogger(request);
    await activityLogger.log({
      user_id: updatedProfile.id,
      action: ActivityTypes.PROFILE_AVATAR_UPDATE,
      resource_type: ResourceTypes.USER,
      description: 'Removed profile avatar',
      metadata: {
        previous_avatar: profile.avatar_url,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Avatar removed successfully',
    });
  } catch (error) {
    logger.error('Error in avatar delete API:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
