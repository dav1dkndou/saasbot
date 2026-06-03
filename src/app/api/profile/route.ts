import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { ProfileService } from '@/services/profile';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';
import { CacheInvalidation } from '@/lib/cache-keys';
import { withErrorHandler, errorResponse, parseBody, AuthenticationError, ValidationError } from '@/features/common';
import { validateUserProfile } from '@/lib/profile-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type GetProfilePayload = {
  data: unknown;
  profileWarnings?: string[];
};

const isMissingUsernameColumnError = (message?: string): boolean => {
  const normalized = message?.toLowerCase() || '';
  return normalized.includes("'username'") && normalized.includes('profiles') && normalized.includes('column');
};

const PROFILE_CACHE_TTL_MS = 30_000;
const profileCache = new Map<string, CacheEntry<GetProfilePayload>>();
const inFlight = new Map<string, Promise<unknown>>();

const getCachedProfile = (userId: string): GetProfilePayload | null => {
  const entry = profileCache.get(userId);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      profileCache.delete(userId);
    }
    return null;
  }
  return entry.data;
};

const setCachedProfile = (userId: string, data: GetProfilePayload): void => {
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

const getProfileData = async (userId: string, fallbackEmail = '', fallbackName = ''): Promise<GetProfilePayload> => {
  const cached = getCachedProfile(userId);
  if (cached) {
    return cached;
  }

  return withInFlight(`profile:${userId}`, async () => {
    const existing = getCachedProfile(userId);
    if (existing) {
      return existing;
    }

    const supabase = await createServerSupabase();
    const adminSupabase = createServiceRoleSupabase();
    const profileService = new ProfileService(supabase, adminSupabase);

    let result = await profileService.getProfile(userId);

    if (!result.success && result.error?.includes('not found')) {
      const createResult = await profileService.createDefaultProfile(userId, {
        email: fallbackEmail,
        full_name: fallbackName,
      });

      if (!createResult.success) {
        throw new Error('Failed to create profile');
      }

      result = {
        success: true,
        data: createResult.data,
      };
    }

    if (!result.success) {
      throw new Error(result.error || 'Failed to fetch profile');
    }

    const validation = await validateUserProfile(userId);

    const payload: GetProfilePayload = {
      data: result.data,
      ...(validation.errors.length > 0 && { profileWarnings: validation.errors }),
    };

    setCachedProfile(userId, payload);
    return payload;
  });
};

export const GET = withErrorHandler(async (_request: NextRequest) => {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError('Unauthorized');
  }

  const payload = await getProfileData(
    user.id,
    user.email || '',
    (user.user_metadata?.full_name as string) || (user.user_metadata?.name as string) || '',
  );

  return NextResponse.json({
    success: true,
    ...payload,
  });
});

export const PUT = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError('Unauthorized');
  }

  const body = await parseBody<{
    full_name?: string;
    username?: string;
    phone?: string;
    email?: string;
    password?: string;
  }>(request);

  if (!body.full_name && !body.username && body.phone === undefined && !body.email) {
    throw new ValidationError('At least one field is required');
  }

  let emailChanged = false;

  if (body.email && body.email !== user.email) {
    if (!body.password) {
      throw new ValidationError('Password diperlukan untuk mengganti email');
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: user.email!,
      password: body.password,
    });

    if (signInError) {
      throw new ValidationError('Password salah. Silakan coba lagi.');
    }

    const adminSupabase = createServiceRoleSupabase();
    const { error: emailError } = await adminSupabase.auth.admin.updateUserById(user.id, {
      email: body.email,
      email_confirm: true,
    });

    if (emailError) {
      return errorResponse(`Failed to update email: ${emailError.message}`, 400);
    }

    emailChanged = true;
  }

  const updateData: Record<string, unknown> = {};
  if (body.full_name) updateData.full_name = body.full_name;
  if (body.username) updateData.username = body.username;
  if (body.phone !== undefined) updateData.phone = body.phone;
  if (body.email) updateData.email = body.email;

  let updatedProfile: Record<string, unknown> | null = null;
  if (Object.keys(updateData).length > 0) {
    const { data, error: updateError } = await supabase
      .from('profiles')
      .update(updateData)
      .eq('user_id', user.id)
      .select()
      .single();

    if (!updateError) {
      updatedProfile = data as Record<string, unknown>;
    } else if (body.username && isMissingUsernameColumnError(updateError.message)) {
      const { username: _ignoredUsername, ...fallbackUpdateData } = updateData;

      if (Object.keys(fallbackUpdateData).length === 0) {
        const { data: currentProfile, error: currentProfileError } = await supabase
          .from('profiles')
          .select()
          .eq('user_id', user.id)
          .single();

        if (currentProfileError) {
          throw new Error('Failed to fetch profile');
        }

        updatedProfile = (currentProfile as Record<string, unknown>) || null;
      } else {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from('profiles')
          .update(fallbackUpdateData)
          .eq('user_id', user.id)
          .select()
          .single();

        if (fallbackError) {
          throw new Error('Failed to update profile');
        }

        updatedProfile = fallbackData as Record<string, unknown>;
      }
    } else {
      throw new Error('Failed to update profile');
    }
  } else {
    const { data } = await supabase.from('profiles').select().eq('user_id', user.id).single();
    updatedProfile = (data as Record<string, unknown>) || null;
  }

  await CacheInvalidation.invalidateUser(user.id);
  invalidateProfileCache(user.id);

  const activityLogger = new ActivityLogger(request);
  await activityLogger.log({
    user_id: (updatedProfile?.id as string) || user.id,
    action: ActivityTypes.PROFILE_UPDATE,
    resource_type: ResourceTypes.USER,
    description: emailChanged ? 'Email changed successfully' : 'Updated profile information',
    metadata: {
      updated_fields: Object.keys(updateData),
      changes: updateData,
      email_changed: emailChanged,
    },
  });

  return NextResponse.json({
    success: true,
    data: {
      profile: updatedProfile,
      message: emailChanged
        ? 'Email berhasil diubah. Silakan login dengan email baru.'
        : 'Profile updated successfully',
      emailChanged,
    },
  });
});
