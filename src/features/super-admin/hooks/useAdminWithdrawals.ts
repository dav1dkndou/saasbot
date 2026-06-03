'use client'

import { useQuery } from '@tanstack/react-query'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'

export type { WithdrawalRequest } from '../types'

type WithdrawalStatsRow = {
  status: 'pending' | 'approved' | 'completed' | 'rejected'
  amount: number | string | null
}

const WITHDRAWALS_QUERY_KEY = 'admin-withdrawals'
const WITHDRAWAL_STATS_QUERY_KEY = 'admin-withdrawal-stats'
const STALE_TIME_MS = 30 * 1000
const REFETCH_INTERVAL_MS = 60 * 1000

function toAmount(value: number | string | null): number {
  return Number(value) || 0
}

function getAmountByStatus(rows: WithdrawalStatsRow[], status: WithdrawalStatsRow['status']): number {
  return rows
    .filter(row => row.status === status)
    .reduce((sum, row) => sum + toAmount(row.amount), 0)
}

function countByStatus(rows: WithdrawalStatsRow[], status: WithdrawalStatsRow['status']): number {
  return rows.filter(row => row.status === status).length
}

export function useAdminWithdrawals(status?: string) {
  const supabase = createClientComponentClient()

  return useQuery({
    queryKey: [WITHDRAWALS_QUERY_KEY, status],
    queryFn: async () => {
      let query = supabase
        .from('withdrawal_requests')
        .select(`
          *,
          profiles:user_id (
            id, email, full_name
          )
        `)
        .order('created_at', { ascending: false })

      if (status && status !== 'all') {
        query = query.eq('status', status)
      }

      const { data, error } = await query

      if (error) throw error
      return data ?? []
    },
    staleTime: STALE_TIME_MS,
    refetchInterval: REFETCH_INTERVAL_MS,
  })
}

export function useAdminWithdrawalStats() {
  const supabase = createClientComponentClient()

  return useQuery({
    queryKey: [WITHDRAWAL_STATS_QUERY_KEY],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('withdrawal_requests')
        .select('status, amount')

      if (error) throw error

      const rows = (data ?? []) as WithdrawalStatsRow[]

      return {
        total: rows.length,
        pending: countByStatus(rows, 'pending'),
        approved: countByStatus(rows, 'approved'),
        completed: countByStatus(rows, 'completed'),
        rejected: countByStatus(rows, 'rejected'),
        totalAmount: rows.reduce((sum, row) => sum + toAmount(row.amount), 0),
        pendingAmount: getAmountByStatus(rows, 'pending'),
        completedAmount: getAmountByStatus(rows, 'completed'),
      }
    },
    staleTime: STALE_TIME_MS,
  })
}
