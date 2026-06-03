import { apiInstance } from '@/lib/axios'
import { ApiResponse } from '@/types/global'
import { SuperAdminBot } from '../types'

interface FetchBotsParams {
  page?: number
  limit?: number
  status?: string
}

type BotsPagination = {
  page?: number
  limit?: number
  total_items?: number
  total_pages?: number
}

type FetchBotsData = {
  bots: SuperAdminBot[]
  pagination: BotsPagination
}

export async function fetchSuperAdminBots(params?: FetchBotsParams): Promise<SuperAdminBot[]> {
  const response = await apiInstance.get<ApiResponse<FetchBotsData>>('/api/super-admin/bots', {
    params,
  })

  if (!response.data.success) {
    throw new Error('Failed to fetch bots')
  }

  return response.data.data?.bots ?? []
}
