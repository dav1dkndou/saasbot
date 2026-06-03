import { apiInstance } from '@/lib/axios'
import { SuperAdminUser, UserStats } from '../types'

interface FetchUsersResponse {
  users: SuperAdminUser[]
  new_users: SuperAdminUser[]
  stats: UserStats
}

interface FetchUsersParams {
  page?: number
  limit?: number
  search?: string
  status?: string
}

export async function fetchSuperAdminUsers(params?: FetchUsersParams): Promise<FetchUsersResponse> {
  const response = await apiInstance.get<FetchUsersResponse>('/api/super-admin/users/all', {
    params,
    headers: {
      'Cache-Control': 'no-cache',
    },
  })

  if (!response.data) {
    throw new Error('Failed to fetch super admin users')
  }

  return response.data
}
