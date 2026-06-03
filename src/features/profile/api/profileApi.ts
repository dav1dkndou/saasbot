import { apiInstance } from '@/lib/axios';
import type {
  AutoRenewalSettings,
  NotificationSettings,
  ProfileStats,
  RevenueStats,
  UserProfile,
  UpdateProfileParams
} from '../types/index';

type ApiResponseBase = {
  success: boolean;
  error?: string;
};

type ProfileStatsResponse = ApiResponseBase & {
  stats?: ProfileStats;
};

type NotificationSettingsResponse = ApiResponseBase & {
  settings?: NotificationSettings;
};

type AutoRenewalSettingsResponse = ApiResponseBase & {
  settings?: AutoRenewalSettings;
};

type UpdateProfileResponse = ApiResponseBase & {
  profile?: UserProfile;
  emailChanged?: boolean;
};

const PROFILE_STATS_ENDPOINT = '/api/profile/stats';
const WITHDRAWAL_STATS_ENDPOINT = '/api/withdrawals?action=stats';
const PROFILE_NOTIFICATIONS_ENDPOINT = '/api/profile/notifications';
const AUTO_RENEWAL_ENDPOINT = '/api/subscription/auto-renewal';
const PROFILE_ENDPOINT = '/api/profile';
const CANCEL_SUBSCRIPTION_ENDPOINT = '/api/subscription/cancel';

const DEFAULT_PROFILE_STATS: ProfileStats = {
  activeBots: 0,
  totalStores: 0,
  totalProducts: 0,
  ordersThisMonth: 0,
};

const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  email_notifications: true,
  push_notifications: true,
  marketing_emails: false,
};

const DEFAULT_AUTO_RENEWAL_SETTINGS: AutoRenewalSettings = {
  enabled: false,
  payment_method: 'qris',
};

function ensureSuccess<T extends ApiResponseBase>(data: T): T {
  if (!data.success && data.error) {
    throw new Error(data.error);
  }

  return data;
}

function normalizeRevenueStats(data: RevenueStats): RevenueStats {
  return {
    totalRevenue: data.totalRevenue || 0,
    availableRevenue: data.availableRevenue || 0,
    totalWithdrawn: data.totalWithdrawn || 0,
    pendingWithdraw: data.pendingWithdraw || 0,
  };
}

export async function fetchProfileStats(): Promise<ProfileStats> {
  const { data } = await apiInstance.get<ProfileStatsResponse>(PROFILE_STATS_ENDPOINT);
  const response = ensureSuccess(data);

  return response.stats || DEFAULT_PROFILE_STATS;
}

export async function fetchRevenueStats(): Promise<RevenueStats> {
  const { data } = await apiInstance.get<RevenueStats>(WITHDRAWAL_STATS_ENDPOINT);

  return normalizeRevenueStats(data);
}

export async function fetchNotificationSettings(): Promise<NotificationSettings> {
  const { data } = await apiInstance.get<NotificationSettingsResponse>(PROFILE_NOTIFICATIONS_ENDPOINT);
  const response = ensureSuccess(data);

  return response.settings || DEFAULT_NOTIFICATION_SETTINGS;
}

export async function updateNotificationSettings(
  settings: NotificationSettings
): Promise<{ success: boolean }> {
  const { data } = await apiInstance.put<ApiResponseBase>(PROFILE_NOTIFICATIONS_ENDPOINT, settings);

  return ensureSuccess(data);
}

export async function fetchAutoRenewalSettings(): Promise<AutoRenewalSettings> {
  const { data } = await apiInstance.get<AutoRenewalSettingsResponse>(AUTO_RENEWAL_ENDPOINT);
  const response = ensureSuccess(data);

  return response.settings || DEFAULT_AUTO_RENEWAL_SETTINGS;
}

export async function updateAutoRenewalSettings(
  settings: AutoRenewalSettings
): Promise<{ success: boolean }> {
  const { data } = await apiInstance.put<ApiResponseBase>(AUTO_RENEWAL_ENDPOINT, settings);

  return ensureSuccess(data);
}

export async function updateProfile(
  params: UpdateProfileParams
): Promise<UpdateProfileResponse> {
  const { data } = await apiInstance.put<UpdateProfileResponse>(PROFILE_ENDPOINT, params);

  return ensureSuccess(data);
}

export async function cancelSubscription(userId: string): Promise<{ success: boolean }> {
  const { data } = await apiInstance.post<ApiResponseBase>(CANCEL_SUBSCRIPTION_ENDPOINT, { userId });

  return ensureSuccess(data);
}
