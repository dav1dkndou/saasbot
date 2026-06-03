import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase'
import { serverCache } from '@/lib/server-cache'
import { CacheKeys, CacheInvalidation, CACHE_TTL } from '@/lib/cache-keys'
import { sendWithdrawalCompletedEmail, sendWithdrawalRejectedEmail } from '@/lib/withdrawal-notifications'
import { withdrawalsService } from '@/services/withdrawals'
import type {
  ProfileSummary,
  WithdrawalWithProfile,
  WithdrawalListResult,
  UpdatableWithdrawalStatus,
  UpdateWithdrawalStatusParams,
  UpdateWithdrawalStatusResult,
  WithdrawalStatsResult,
} from './types'

const STATUS_ALL = 'all'
const STATUS_PENDING = 'pending'
const STATUS_APPROVED = 'approved'
const STATUS_COMPLETED = 'completed'
const STATUS_REJECTED = 'rejected'
const WITHDRAWAL_UPDATE_ERROR = 'Failed to update withdrawal status'

type WithdrawalRow = Omit<WithdrawalWithProfile, 'profiles' | 'processed_by_profile'>

class AdminWithdrawalsService {
  private supabase = createServiceRoleSupabase()

  private buildFallbackProfile(userId: string): ProfileSummary {
    const shortId = userId.slice(0, 8)
    return {
      full_name: `User ${shortId}`,
      email: `user-${shortId}@example.com`,
    }
  }

  private async getProfileSummary(userId: string): Promise<ProfileSummary | null> {
    const { data } = await this.supabase
      .from('profiles')
      .select('full_name, email')
      .eq('user_id', userId)
      .single()

    return (data as ProfileSummary | null) || null
  }

  private normalizeStatusFilter(status?: string): string | undefined {
    if (!status || status === STATUS_ALL) {
      return undefined
    }

    return status
  }

  private isValidUpdateStatus(status: string): status is UpdatableWithdrawalStatus {
    return status === STATUS_APPROVED || status === STATUS_COMPLETED || status === STATUS_REJECTED
  }

  private async enrichWithdrawal(withdrawal: WithdrawalRow): Promise<WithdrawalWithProfile> {
    const userProfile = await this.getProfileSummary(withdrawal.user_id)

    let processedByProfile: ProfileSummary | null = null
    if (withdrawal.processed_by) {
      processedByProfile = await this.getProfileSummary(withdrawal.processed_by)
    }

    return {
      ...withdrawal,
      profiles: userProfile || this.buildFallbackProfile(withdrawal.user_id),
      processed_by_profile: processedByProfile,
    }
  }

  private sumAmounts(withdrawals: Array<{ amount: number | string }>): number {
    return withdrawals.reduce((sum, withdrawal) => sum + Number(withdrawal.amount), 0)
  }

  private async sendStatusEmail(
    status: UpdatableWithdrawalStatus,
    userProfile: ProfileSummary | null,
    updatedWithdrawal: WithdrawalRow,
    withdrawalId: string,
    rejectionReason?: string
  ): Promise<void> {
    if (status === STATUS_COMPLETED && userProfile?.email) {
      sendWithdrawalCompletedEmail({
        userName: userProfile.full_name || 'User',
        userEmail: userProfile.email,
        amount: updatedWithdrawal.amount,
        netAmount: updatedWithdrawal.net_amount,
        adminFee: updatedWithdrawal.admin_fee,
        bankName: updatedWithdrawal.bank_name,
        accountNumber: updatedWithdrawal.account_number,
        accountName: updatedWithdrawal.account_name,
        referenceNumber: updatedWithdrawal.reference_number || withdrawalId,
        completedAt: new Date().toLocaleString('id-ID'),
      }).catch((err) => {
        console.error('[AdminWithdrawals] Completion email failed:', err)
      })

      return
    }

    if (status === STATUS_REJECTED && userProfile?.email && rejectionReason) {
      sendWithdrawalRejectedEmail({
        userName: userProfile.full_name || 'User',
        userEmail: userProfile.email,
        amount: updatedWithdrawal.amount,
        netAmount: updatedWithdrawal.net_amount,
        adminFee: updatedWithdrawal.admin_fee,
        bankName: updatedWithdrawal.bank_name,
        accountNumber: updatedWithdrawal.account_number,
        accountName: updatedWithdrawal.account_name,
        referenceNumber: updatedWithdrawal.reference_number || withdrawalId,
        rejectionReason,
      }).catch((err) => {
        console.error('[AdminWithdrawals] Rejection email failed:', err)
      })
    }
  }

  async getWithdrawals(
    status?: string,
    page: number = 1,
    limit: number = 10
  ): Promise<WithdrawalListResult> {
    const offset = (page - 1) * limit
    const cacheKey = CacheKeys.adminWithdrawals(status, page)
    const statusFilter = this.normalizeStatusFilter(status)

    const cached = await serverCache.get<WithdrawalListResult>(cacheKey)
    if (cached) {
      logger.dev(`[AdminWithdrawals] Cache HIT: ${cacheKey}`)
      return cached
    }

    let query = this.supabase
      .from('withdrawal_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (statusFilter) {
      query = query.eq('status', statusFilter)
    }

    const { data: withdrawals, error } = await query

    if (error) {
      throw new Error(`Failed to fetch withdrawals: ${error.message}`)
    }

    let countQuery = this.supabase
      .from('withdrawal_requests')
      .select('*', { count: 'exact', head: true })

    if (statusFilter) {
      countQuery = countQuery.eq('status', statusFilter)
    }

    const { count: totalCount } = await countQuery

    const withdrawalsWithUserData = await Promise.all((withdrawals || []).map((withdrawal) => this.enrichWithdrawal(withdrawal as WithdrawalRow)))

    const result: WithdrawalListResult = {
      success: true,
      withdrawals: withdrawalsWithUserData,
      pagination: {
        page,
        limit,
        total: totalCount || 0,
        totalPages: Math.ceil((totalCount || 0) / limit),
      },
    }

    await serverCache.set(cacheKey, result, { ttl: CACHE_TTL.WITHDRAWAL_LIST })
    logger.dev(`[AdminWithdrawals] Cached: ${cacheKey}`)

    return result
  }

  async updateWithdrawalStatus(
    params: UpdateWithdrawalStatusParams
  ): Promise<UpdateWithdrawalStatusResult> {
    const { withdrawalId, status, processedBy, notes, rejectionReason } = params

    if (!this.isValidUpdateStatus(status)) {
      return {
        success: false,
        error: 'Invalid status',
      }
    }

    if (status === STATUS_REJECTED && !rejectionReason) {
      return {
        success: false,
        error: 'Rejection reason is required',
      }
    }

    const { data, error } = await this.supabase.rpc('update_withdrawal_status', {
      p_withdrawal_id: withdrawalId,
      p_status: status,
      p_processed_by: processedBy,
      p_notes: notes,
      p_rejection_reason: rejectionReason,
    })

    if (error) {
      console.error('[AdminWithdrawals] Error updating status:', error)
      return {
        success: false,
        error: WITHDRAWAL_UPDATE_ERROR,
      }
    }

    const result = data?.[0]
    if (!result?.success) {
      return {
        success: false,
        error: result?.error_message || WITHDRAWAL_UPDATE_ERROR,
      }
    }

    const { data: updatedWithdrawal } = await this.supabase
      .from('withdrawal_requests')
      .select('*')
      .eq('id', withdrawalId)
      .single()

    let withdrawalWithProfile: WithdrawalWithProfile | undefined

    if (updatedWithdrawal) {
      const updatedWithdrawalRow = updatedWithdrawal as WithdrawalRow
      const userProfile = await this.getProfileSummary(updatedWithdrawal.user_id)
      withdrawalWithProfile = await this.enrichWithdrawal(updatedWithdrawalRow)

      const { data: adminProfile } = await this.supabase
        .from('profiles')
        .select('id')
        .eq('user_id', processedBy)
        .single()

      if (adminProfile?.id) {
        await this.supabase.from('activity_logs').insert({
          user_id: adminProfile.id,
          action: `withdrawal_${status}`,
          details: `Withdrawal ${withdrawalId} ${status}${rejectionReason ? `: ${rejectionReason}` : ''}`,
          metadata: {
            withdrawal_id: withdrawalId,
            status,
            notes,
            rejection_reason: rejectionReason,
          },
        })
      }

      await this.sendStatusEmail(status, userProfile, updatedWithdrawalRow, withdrawalId, rejectionReason)
    }

    await CacheInvalidation.invalidateWithdrawals(updatedWithdrawal?.user_id)

    return {
      success: true,
      message: `Withdrawal ${status} successfully`,
      withdrawal: withdrawalWithProfile,
    }
  }

  async getWithdrawalStats(userId?: string): Promise<WithdrawalStatsResult> {
    const cacheKey = CacheKeys.adminWithdrawalStats(userId)

    const cached = await serverCache.get<WithdrawalStatsResult>(cacheKey)
    if (cached) {
      logger.dev(`[AdminWithdrawals] Stats cache HIT: ${cacheKey}`)
      return cached
    }

    let withdrawalQuery = this.supabase
      .from('withdrawal_requests')
      .select('amount, status, created_at')

    if (userId) {
      withdrawalQuery = withdrawalQuery.eq('user_id', userId)
    }

    const { data: withdrawals, error } = await withdrawalQuery

    if (error) {
      throw new Error(`Failed to get withdrawal stats: ${error.message}`)
    }

    let totalRevenue = 0
    let availableRevenue = 0

    if (userId) {
      const stats = await withdrawalsService.getWithdrawalStats(userId)
      totalRevenue = stats.totalRevenue
      availableRevenue = stats.availableRevenue
    }

    const rawWithdrawals = withdrawals || []
    const completedWithdrawals = rawWithdrawals.filter((withdrawal) => withdrawal.status === STATUS_COMPLETED)
    const pendingAndApprovedWithdrawals = rawWithdrawals.filter(
      (withdrawal) => withdrawal.status === STATUS_PENDING || withdrawal.status === STATUS_APPROVED
    )

    const result: WithdrawalStatsResult = {
      success: true,
      stats: {
        total: rawWithdrawals.length,
        pending: rawWithdrawals.filter((withdrawal) => withdrawal.status === STATUS_PENDING).length,
        approved: rawWithdrawals.filter((withdrawal) => withdrawal.status === STATUS_APPROVED).length,
        completed: completedWithdrawals.length,
        rejected: rawWithdrawals.filter((withdrawal) => withdrawal.status === STATUS_REJECTED).length,
        totalAmount: this.sumAmounts(rawWithdrawals),
        completedAmount: this.sumAmounts(completedWithdrawals),
        pendingAmount: this.sumAmounts(pendingAndApprovedWithdrawals),
        ...(userId && {
          totalRevenue,
          availableRevenue,
        }),
      },
    }

    await serverCache.set(cacheKey, result, { ttl: CACHE_TTL.WITHDRAWAL_STATS })
    logger.dev(`[AdminWithdrawals] Stats cached: ${cacheKey}`)

    return result
  }
}

export const adminWithdrawalsService = new AdminWithdrawalsService()
