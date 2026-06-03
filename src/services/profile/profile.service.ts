import { SupabaseClient } from '@supabase/supabase-js';
import type {
  Profile,
  ProfileUpdateData,
  ProfileStats,
  ProfileServiceResult,
  ProfileAvatarUploadResult
} from './types';

const TABLE_PROFILES = 'profiles';
const TABLE_ORDERS = 'orders';
const TABLE_PRODUCTS = 'products';
const TABLE_STORES = 'stores';
const STORAGE_BUCKET_PROFILES = 'profiles';

const ERROR_PROFILE_NOT_FOUND = 'Profile not found';
const ERROR_CREATE_PROFILE_PREFIX = 'Failed to create profile: ';
const ERROR_REQUIRE_ONE_FIELD = 'At least one field is required';
const ERROR_ADMIN_REQUIRED = 'Admin client required for email change';
const ERROR_INVALID_PASSWORD = 'Password salah. Silakan coba lagi.';
const ERROR_UPDATE_EMAIL_PREFIX = 'Failed to update email: ';

const PROFILE_NOT_FOUND_CODE = 'PGRST116';
const DEFAULT_BALANCE = 0;
const DEFAULT_TOTAL_SPENT = 0;
const AVATAR_DIR = 'avatars';

type ProfileMetadata = {
  email?: string;
  full_name?: string;
  username?: string;
};

type SupabaseErrorLike = {
  message?: string;
};

export class ProfileService {
  constructor(
    private supabase: SupabaseClient,
    private adminSupabase?: SupabaseClient
  ) { }

  private getClient(): SupabaseClient {
    return this.adminSupabase || this.supabase;
  }

  private getUsernameFallback(metadata?: ProfileMetadata): string {
    return metadata?.username || metadata?.email?.split('@')[0] || '';
  }

  private isMissingUsernameColumnError(error: SupabaseErrorLike | null): boolean {
    const message = error?.message?.toLowerCase() || '';
    return (
      message.includes("'username'") &&
      message.includes('profiles') &&
      message.includes('column')
    );
  }

  private buildProfileUpdateFields(updateData: ProfileUpdateData): Record<string, unknown> {
    const updateFields: Record<string, unknown> = {};

    if (updateData.full_name) updateFields.full_name = updateData.full_name;
    if (updateData.username) updateFields.username = updateData.username;
    if (updateData.phone !== undefined) updateFields.phone = updateData.phone;
    if (updateData.email) updateFields.email = updateData.email;

    return updateFields;
  }

  private getAvatarFilePath(userId: string, file: File): string {
    const fileExt = file.name.split('.').pop();
    const fileName = `${userId}-${Date.now()}.${fileExt}`;
    return `${AVATAR_DIR}/${fileName}`;
  }

  private calculateTotalSpent(orders: Array<{ total_amount?: number }> | null): number {
    return orders?.reduce((sum, order) => sum + (order.total_amount || 0), 0) || 0;
  }

  async getProfile(userId: string): Promise<ProfileServiceResult<Profile>> {
    const client = this.getClient();

    const { data: profile, error } = await client
      .from(TABLE_PROFILES)
      .select('*')
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.code === PROFILE_NOT_FOUND_CODE) {
        return this.createDefaultProfile(userId);
      }
      return { success: false, error: error.message };
    }

    return { success: true, data: profile };
  }

  async createDefaultProfile(userId: string, metadata?: {
    email?: string;
    full_name?: string;
    username?: string;
  }): Promise<ProfileServiceResult<Profile>> {
    const client = this.getClient();

    const insertPayload: Record<string, unknown> = {
      user_id: userId,
      email: metadata?.email || '',
      full_name: metadata?.full_name || '',
      username: this.getUsernameFallback(metadata),
      balance: DEFAULT_BALANCE,
      total_spent: DEFAULT_TOTAL_SPENT
    };

    const { data: createdWithUsername, error: createWithUsernameError } = await client
      .from(TABLE_PROFILES)
      .insert([insertPayload])
      .select()
      .single();

    if (!createWithUsernameError && createdWithUsername) {
      return { success: true, data: createdWithUsername };
    }

    if (!this.isMissingUsernameColumnError(createWithUsernameError)) {
      return {
        success: false,
        error: `${ERROR_CREATE_PROFILE_PREFIX}${createWithUsernameError?.message || 'Unknown error'}`
      };
    }

    // Backward compatibility for production schemas that do not include profiles.username.
    const { username: _username, ...payloadWithoutUsername } = insertPayload;

    const { data: createdWithoutUsername, error: createWithoutUsernameError } = await client
      .from(TABLE_PROFILES)
      .insert([payloadWithoutUsername])
      .select()
      .single();

    if (createWithoutUsernameError || !createdWithoutUsername) {
      return {
        success: false,
        error: `${ERROR_CREATE_PROFILE_PREFIX}${createWithoutUsernameError?.message || 'Unknown error'}`
      };
    }

    return { success: true, data: createdWithoutUsername };
  }

  async updateProfile(
    userId: string,
    updateData: ProfileUpdateData
  ): Promise<ProfileServiceResult<Profile>> {
    const updateFields = this.buildProfileUpdateFields(updateData);

    if (Object.keys(updateFields).length === 0) {
      return { success: false, error: ERROR_REQUIRE_ONE_FIELD };
    }

    const { data, error } = await this.supabase
      .from(TABLE_PROFILES)
      .update(updateFields)
      .eq('user_id', userId)
      .select()
      .single();

    if (!error) {
      return { success: true, data };
    }

    if (!('username' in updateFields) || !this.isMissingUsernameColumnError(error)) {
      return { success: false, error: error.message };
    }

    const { username: _username, ...fallbackUpdateFields } = updateFields;

    if (Object.keys(fallbackUpdateFields).length === 0) {
      const { data: currentProfile, error: readError } = await this.supabase
        .from(TABLE_PROFILES)
        .select()
        .eq('user_id', userId)
        .single();

      if (readError) {
        return { success: false, error: readError.message };
      }

      return { success: true, data: currentProfile };
    }

    const { data: fallbackData, error: fallbackError } = await this.supabase
      .from(TABLE_PROFILES)
      .update(fallbackUpdateFields)
      .eq('user_id', userId)
      .select()
      .single();

    if (fallbackError) {
      return { success: false, error: fallbackError.message };
    }

    return { success: true, data: fallbackData };
  }

  async updateEmail(
    userId: string,
    currentEmail: string,
    newEmail: string,
    password: string
  ): Promise<ProfileServiceResult<null>> {
    if (!this.adminSupabase) {
      return { success: false, error: ERROR_ADMIN_REQUIRED };
    }

    const { error: signInError } = await this.supabase.auth.signInWithPassword({
      email: currentEmail,
      password
    });

    if (signInError) {
      return { success: false, error: ERROR_INVALID_PASSWORD };
    }

    const { error: emailError } = await this.adminSupabase.auth.admin.updateUserById(
      userId,
      { email: newEmail, email_confirm: true }
    );

    if (emailError) {
      return { success: false, error: `${ERROR_UPDATE_EMAIL_PREFIX}${emailError.message}` };
    }

    await this.supabase
      .from(TABLE_PROFILES)
      .update({ email: newEmail })
      .eq('user_id', userId);

    return { success: true, emailChanged: true };
  }

  async getProfileStats(userId: string): Promise<ProfileServiceResult<ProfileStats>> {
    const client = this.getClient();

    const { data: profile } = await client
      .from(TABLE_PROFILES)
      .select('id, created_at')
      .eq('user_id', userId)
      .single();

    if (!profile) {
      return { success: false, error: ERROR_PROFILE_NOT_FOUND };
    }

    const { count: orderCount } = await client
      .from(TABLE_ORDERS)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id);

    const { data: spentData } = await client
      .from(TABLE_ORDERS)
      .select('total_amount')
      .eq('user_id', profile.id)
      .eq('payment_status', 'paid');

    const totalSpent = this.calculateTotalSpent(spentData);

    const { count: productCount } = await client
      .from(TABLE_PRODUCTS)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    const { count: storeCount } = await client
      .from(TABLE_STORES)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    return {
      success: true,
      data: {
        total_orders: orderCount || 0,
        total_spent: totalSpent,
        total_products: productCount || 0,
        total_stores: storeCount || 0,
        member_since: profile.created_at
      }
    };
  }

  async updateAvatar(
    userId: string,
    file: File
  ): Promise<ProfileServiceResult<ProfileAvatarUploadResult>> {
    const client = this.getClient();
    const filePath = this.getAvatarFilePath(userId, file);

    const { error: uploadError } = await client.storage
      .from(STORAGE_BUCKET_PROFILES)
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: true
      });

    if (uploadError) {
      return { success: false, error: uploadError.message };
    }

    const { data: { publicUrl } } = client.storage
      .from(STORAGE_BUCKET_PROFILES)
      .getPublicUrl(filePath);

    await client
      .from(TABLE_PROFILES)
      .update({ avatar_url: publicUrl })
      .eq('user_id', userId);

    return {
      success: true,
      data: {
        avatar_url: filePath,
        public_url: publicUrl
      }
    };
  }
}
