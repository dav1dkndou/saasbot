import { apiInstance } from '@/lib/axios'
import { ApiResponse } from '@/types/global'
import { SuperAdminStats } from '../types'

const DEFAULT_SUPER_ADMIN_STATS: SuperAdminStats = {
  totalUsers: 0,
  activeUsers: 0,
  newUsersToday: 0,
  totalRevenue: 0,
}

export async function fetchSuperAdminStats(): Promise<SuperAdminStats> {
  const response = await apiInstance.get<ApiResponse<SuperAdminStats>>('/api/super-admin/stats')

  if (!response.data.success) {
    throw new Error('Failed to fetch super admin stats')
  }

  return response.data.data ?? DEFAULT_SUPER_ADMIN_STATS
}
