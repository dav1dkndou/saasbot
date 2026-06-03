export interface ActivityLog {
  id: string
  user_id: string
  action: string
  resource_type: string | null
  resource_id: string | null
  description: string | null
  ip_address: string | null
  user_agent: string | null
  metadata: Record<string, unknown>
  created_at: string
  profiles: {
    id: string
    email: string
    full_name: string | null
  } | null
}

export interface ActivityStats {
  today: number
  yesterday: number
  week: number
  month: number
  total: number
}

export interface ActivityFilters {
  search: string
  action: string
  resource_type: string
  user_id: string
  date_from: string
  date_to: string
}

export interface ActivityLogsResponse {
  logs: ActivityLog[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNextPage: boolean
    hasPrevPage: boolean
  }
  filters: {
    actions: string[]
    resourceTypes: string[]
  }
}
