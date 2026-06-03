import type { FilterParams } from '@/features/common';

export type AdminUserStatus =
  | 'all'
  | 'active'
  | 'inactive'
  | 'suspended'
  | 'cancelled'
  | 'expired';

export type AdminBotStatus = 'all' | 'active' | 'inactive' | 'suspended';
export type SuperAdminListStatus = AdminUserStatus | AdminBotStatus;

export interface PaginatedData {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: {
    items: T[];
    pagination: PaginationInfo;
  };
}

export interface SuperAdminStats {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  totalRevenue: number;
  totalBots: number;
  totalTransactions: number;
}

export interface SuperAdminUser {
  id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  subscription_plan: string;
  subscription_status: string;
  subscription_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserListResponse {
  success: boolean;
  data: {
    users: SuperAdminUser[];
    pagination: PaginationInfo;
  };
}

export interface PaginationInfo {
  page: PaginatedData['page'];
  limit: PaginatedData['limit'];
  total: PaginatedData['total'];
  totalPages: PaginatedData['totalPages'];
}

export interface UserListOptions extends FilterParams {
  page?: number;
  limit?: number;
  status?: SuperAdminListStatus;
}

export interface SuperAdminBot {
  id: string;
  user_id: string;
  name: string;
  username: string;
  token: string;
  status: 'active' | 'inactive' | 'suspended';
  created_at: string;
}

export interface BotListResponse {
  success: boolean;
  data: {
    bots: SuperAdminBot[];
    pagination: PaginationInfo;
  };
}

export interface ActivityLog {
  id: string;
  user_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  description: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export type ActivityLogCreateInput = Omit<ActivityLog, 'id' | 'created_at' | 'ip_address' | 'user_agent'>;

export interface ActivityLogListResponse {
  success: boolean;
  data: {
    logs: ActivityLog[];
    pagination: PaginationInfo;
  };
}

export interface SystemSettings {
  id: string;
  key: string;
  value: unknown;
  description: string | null;
  category: string;
  updated_at: string;
}

export interface SystemSettingRecord {
  key: string;
  value: unknown;
}

export interface TransactionSummary {
  total: number;
  completed: number;
  pending: number;
  failed: number;
  totalAmount: number;
}
