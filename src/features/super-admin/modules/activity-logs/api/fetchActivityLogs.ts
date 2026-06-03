import { apiInstance } from '@/lib/axios'
import { ApiResponse } from '@/types/global'
import { ActivityFilters, ActivityLogsResponse, ActivityStats } from '../types'

interface FetchActivityLogsParams extends Partial<ActivityFilters> {
  page?: number
  limit?: number
}

const DEFAULT_ACTIVITY_LOGS_RESPONSE: ActivityLogsResponse = {
  logs: [],
  pagination: {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false,
  },
  filters: {
    actions: [],
    resourceTypes: [],
  },
}

const DEFAULT_ACTIVITY_STATS: ActivityStats = {
  today: 0,
  yesterday: 0,
  week: 0,
  month: 0,
  total: 0,
}

export async function fetchActivityLogs(params?: FetchActivityLogsParams): Promise<ActivityLogsResponse> {
  const response = await apiInstance.get<ApiResponse<ActivityLogsResponse>>(
    '/api/super-admin/activity-logs',
    { params }
  )
  if (!response.data.success) {
    throw new Error('Failed to fetch activity logs')
  }
  return response.data.data ?? DEFAULT_ACTIVITY_LOGS_RESPONSE
}

export async function fetchActivityStats(): Promise<ActivityStats> {
  const response = await apiInstance.post<ApiResponse<ActivityStats>>(
    '/api/super-admin/activity-logs',
    { type: 'overview' }
  )
  if (!response.data.success) {
    throw new Error('Failed to fetch activity stats')
  }
  return response.data.data ?? DEFAULT_ACTIVITY_STATS
}
