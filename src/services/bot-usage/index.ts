import { createServiceRoleSupabase } from '@/lib/supabase'
import { ensureUserProfile } from '@/lib/profile-utils'

type UsageType =
  | 'message_sent'
  | 'message_received'
  | 'api_call'
  | 'webhook_call'
  | 'order_processed'
  | 'product_delivered'

export interface TrackUsageParams {
  bot_id: string
  user_id: string
  usage_type: UsageType
  quantity?: number
  metadata?: Record<string, unknown>
  order_id?: string | null
}

export interface UsageStatsParams {
  bot_id: string
  user_id: string
  days?: number
}

export interface UsageRecord {
  id: string
  bot_id: string
  user_id: string
  date: string
  usage_type: string
  count: number
  cost: number
  metadata: Record<string, unknown>
}

export interface AggregatedStats {
  [key: string]: {
    total_quantity: number
    total_days: number
    latest_date: string | null
  }
}

export interface TrackUsageResult {
  success: boolean
  usage?: UsageRecord
  message?: string
  error?: string
}

export interface UsageStatsResult {
  success: boolean
  usage_stats?: UsageRecord[]
  aggregated_stats?: AggregatedStats
  period?: { start_date: string; end_date: string; days: number }
  error?: string
}

const VALID_USAGE_TYPES: readonly UsageType[] = [
  'message_sent',
  'message_received',
  'api_call',
  'webhook_call',
  'order_processed',
  'product_delivered'
]

class BotUsageService {
  private supabase = createServiceRoleSupabase()

  private todayDateString(): string {
    return new Date().toISOString().slice(0, 10)
  }

  private dateRange(days: number): { startDateStr: string; endDateStr: string } {
    const endDate = new Date()
    const startDate = new Date()
    startDate.setDate(startDate.getDate() - days)

    return {
      startDateStr: startDate.toISOString().slice(0, 10),
      endDateStr: endDate.toISOString().slice(0, 10),
    }
  }

  private async resolveProfileId(userId: string): Promise<string> {
    const result = await ensureUserProfile(userId)
    return result.profileId
  }

  private aggregateStats(usageStats: UsageRecord[]): AggregatedStats {
    return usageStats.reduce((acc, usage) => {
      const type = usage.usage_type
      if (!acc[type]) {
        acc[type] = { total_quantity: 0, total_days: 0, latest_date: null }
      }
      acc[type].total_quantity += usage.count
      acc[type].total_days += 1
      if (!acc[type].latest_date || usage.date > acc[type].latest_date) {
        acc[type].latest_date = usage.date
      }
      return acc
    }, {} as AggregatedStats)
  }

  async trackUsage(params: TrackUsageParams): Promise<TrackUsageResult> {
    const { bot_id, user_id, usage_type, quantity = 1, metadata = {}, order_id = null } = params

    if (!VALID_USAGE_TYPES.includes(usage_type)) {
      return {
        success: false,
        error: `Invalid usage_type. Must be one of: ${VALID_USAGE_TYPES.join(', ')}`
      }
    }

    let profileId: string
    try {
      profileId = await this.resolveProfileId(user_id)
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to resolve user profile'
      }
    }

    const today = this.todayDateString()

    const { data: existingUsage, error: fetchError } = await this.supabase
      .from('bot_usage')
      .select('*')
      .eq('bot_id', bot_id)
      .eq('user_id', profileId)
      .eq('date', today)
      .eq('usage_type', usage_type)
      .single()

    if (fetchError && fetchError.code !== 'PGRST116') {
      return { success: false, error: 'Failed to check existing usage' }
    }

    let result: UsageRecord

    if (existingUsage) {
      const { data: updatedUsage, error: updateError } = await this.supabase
        .from('bot_usage')
        .update({
          count: existingUsage.count + quantity,
          metadata: {
            ...existingUsage.metadata,
            ...metadata,
            last_order_id: order_id || existingUsage.metadata?.last_order_id,
            updated_at: new Date().toISOString()
          }
        })
        .eq('id', existingUsage.id)
        .select()
        .single()

      if (updateError) {
        return { success: false, error: 'Failed to update bot usage' }
      }

      result = updatedUsage
    } else {
      const { data: newUsage, error: createError } = await this.supabase
        .from('bot_usage')
        .insert({
          bot_id,
          user_id: profileId,
          date: today,
          usage_type,
          count: quantity,
          cost: 0.000000,
          metadata: {
            ...metadata,
            order_id,
            created_at: new Date().toISOString()
          }
        })
        .select()
        .single()

      if (createError) {
        return { success: false, error: 'Failed to create bot usage record' }
      }

      result = newUsage
    }

    return {
      success: true,
      usage: result,
      message: `Bot usage tracked: ${usage_type} for bot ${bot_id}`
    }
  }

  async getUsageStats(params: UsageStatsParams): Promise<UsageStatsResult> {
    const { bot_id, user_id, days = 30 } = params

    let profileId: string
    try {
      profileId = await this.resolveProfileId(user_id)
    } catch {
      return { success: false, error: 'User profile not found' }
    }

    const { startDateStr, endDateStr } = this.dateRange(days)

    const { data: usageStats, error: statsError } = await this.supabase
      .from('bot_usage')
      .select('*')
      .eq('bot_id', bot_id)
      .eq('user_id', profileId)
      .gte('date', startDateStr)
      .lte('date', endDateStr)
      .order('date', { ascending: false })

    if (statsError) {
      return { success: false, error: 'Failed to fetch usage statistics' }
    }

    const normalizedUsageStats = (usageStats || []) as UsageRecord[]
    const aggregated = this.aggregateStats(normalizedUsageStats)

    return {
      success: true,
      usage_stats: normalizedUsageStats,
      aggregated_stats: aggregated,
      period: { start_date: startDateStr, end_date: endDateStr, days }
    }
  }
}

export const botUsageService = new BotUsageService()
