import { logger } from './logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { measureSupabaseQuery } from '@/lib/observability/endpoint-metrics';

const PROFILE_ID_CACHE_TTL_MS = 60 * 1000;

type ProfileRecord = {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string | null;
  subscription_plan?: string | null;
  subscription_status?: string | null;
};

type AuthUserRecord = {
  email?: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
  };
};

type EnsureProfileResult = {
  profileId: string;
  profile: ProfileRecord;
};

const profileIdCache = new Map<string, { profileId: string; expiresAt: number }>();

function readProfileIdCache(authUserId: string): string | null {
  const cached = profileIdCache.get(authUserId);
  if (!cached) return null;

  if (Date.now() > cached.expiresAt) {
    profileIdCache.delete(authUserId);
    return null;
  }

  return cached.profileId;
}

function writeProfileIdCache(authUserId: string, profileId: string) {
  profileIdCache.set(authUserId, {
    profileId,
    expiresAt: Date.now() + PROFILE_ID_CACHE_TTL_MS
  });
}

async function findProfileById(userId: string): Promise<ProfileRecord | null> {
  const supabase = createServiceRoleSupabase();
  const { data } = await measureSupabaseQuery('profiles', () =>
    supabase.from('profiles').select('id, user_id, email, full_name').eq('id', userId).maybeSingle<ProfileRecord>()
  );

  return data || null;
}

async function findProfileByUserId(userId: string): Promise<ProfileRecord | null> {
  const supabase = createServiceRoleSupabase();
  const { data } = await measureSupabaseQuery('profiles', () =>
    supabase.from('profiles').select('id, user_id, email, full_name').eq('user_id', userId).maybeSingle<ProfileRecord>()
  );

  return data || null;
}

function resolveDefaultFullName(authUser: AuthUserRecord): string {
  return (
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    authUser.email?.split('@')[0] ||
    'Unknown User'
  );
}

async function createProfileForAuthUser(userId: string): Promise<ProfileRecord> {
  const supabase = createServiceRoleSupabase();
  const { data: authUserResult, error: authError } = await supabase.auth.admin.getUserById(userId);

  if (authError || !authUserResult.user) {
    logger.error('[ProfileUtils] User not found in auth.users:', authError);
    throw new Error('User profile not found and cannot be created - user does not exist in auth system');
  }

  const authUser = authUserResult.user as AuthUserRecord;
  const { data: newProfile, error: createProfileError } = await measureSupabaseQuery('profiles', () =>
    supabase
      .from('profiles')
      .insert([
        {
          user_id: userId,
          email: authUser.email || '',
          full_name: resolveDefaultFullName(authUser),
          balance: 50000,
          total_spent: 0,
          subscription_plan: 'free',
          subscription_status: 'active'
        }
      ])
      .select('id, user_id, email, full_name')
      .single<ProfileRecord>()
  );

  if (createProfileError || !newProfile) {
    logger.error('[ProfileUtils] Failed to create profile:', createProfileError);
    throw new Error('Failed to create user profile');
  }

  return newProfile;
}

export async function ensureUserProfile(userId: string): Promise<EnsureProfileResult> {
  logger.dev(`[ProfileUtils] Resolving profile for user_id: ${userId}`);

  const profileById = await findProfileById(userId);

  if (profileById) {
    logger.dev(`[ProfileUtils] Found profile by ID: ${profileById.id}`);
    if (profileById.user_id) writeProfileIdCache(profileById.user_id, profileById.id);
    return { profileId: profileById.id, profile: profileById };
  }

  const profileByUserId = await findProfileByUserId(userId);

  if (profileByUserId) {
    logger.dev(`[ProfileUtils] Found profile by user_id: ${profileByUserId.id}`);
    writeProfileIdCache(profileByUserId.user_id, profileByUserId.id);
    return { profileId: profileByUserId.id, profile: profileByUserId };
  }

  logger.dev(`[ProfileUtils] Profile not found, attempting to create for user: ${userId}`);

  const newProfile = await createProfileForAuthUser(userId);

  logger.dev(`[ProfileUtils] Created new profile for user: ${userId} -> ${newProfile.id}`);
  writeProfileIdCache(userId, newProfile.id);
  return { profileId: newProfile.id, profile: newProfile };
}

export async function getProfileId(authUserId: string): Promise<string> {
  try {
    const cachedProfileId = readProfileIdCache(authUserId);
    if (cachedProfileId) {
      return cachedProfileId;
    }

    const { profileId } = await ensureUserProfile(authUserId);
    writeProfileIdCache(authUserId, profileId);
    return profileId;
  } catch (error) {
    logger.error('[ProfileUtils] Failed to get profile ID:', error);
    throw error;
  }
}

export async function validateUserProfile(userId: string): Promise<{
  valid: boolean;
  errors: string[];
  profile?: ProfileRecord;
}> {
  const supabase = createServiceRoleSupabase();
  const errors: string[] = [];

  const { data: profile, error } = await measureSupabaseQuery('profiles', () =>
    supabase
      .from('profiles')
      .select('id, user_id, email, full_name, subscription_plan, subscription_status')
      .eq('user_id', userId)
      .maybeSingle<ProfileRecord>()
  );

  if (error) {
    logger.error('[ProfileUtils] Validation error:', error);
    return { valid: false, errors: ['Failed to fetch profile'] };
  }

  if (!profile) {
    return { valid: false, errors: ['Profile not found'] };
  }

  if (!profile.email) errors.push('Email is required');
  if (!profile.full_name) errors.push('Full name is required');

  return {
    valid: errors.length === 0,
    errors,
    profile
  };
}

export async function ensureMultipleProfiles(userIds: string[]): Promise<Map<string, string>> {
  const profileMap = new Map<string, string>();

  for (const userId of userIds) {
    try {
      const { profileId } = await ensureUserProfile(userId);
      profileMap.set(userId, profileId);
    } catch (error) {
      logger.error(`[ProfileUtils] Failed to ensure profile for ${userId}:`, error);
    }
  }

  return profileMap;
}

export async function checkProfileExists(userId: string): Promise<boolean> {
  const supabase = createServiceRoleSupabase();

  const { data } = await measureSupabaseQuery('profiles', () =>
    supabase
      .from('profiles')
      .select('id')
      .or(`id.eq.${userId},user_id.eq.${userId}`)
      .maybeSingle()
  );

  return !!data;
}
