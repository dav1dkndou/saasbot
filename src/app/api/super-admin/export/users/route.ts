import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError, csvResponse } from '../../_utils'

type ExportUserRow = {
  id: string
  email: string | null
  full_name: string | null
  subscription_plan: string | null
  subscription_status: string | null
  balance: number | null
  total_spent: number | null
  created_at: string
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv } = await assertSuperAdmin(request)
    const { data } = await supabaseSrv
      .from('profiles')
      .select('id,email,full_name,subscription_plan,subscription_status,balance,total_spent,created_at')
      .order('created_at', { ascending: false })

    const rows = (data || []) as ExportUserRow[]

    return await csvResponse('users.csv', rows.map((d) => ({
      id: d.id,
      email: d.email,
      full_name: d.full_name,
      subscription_plan: d.subscription_plan,
      subscription_status: d.subscription_status,
      balance: d.balance,
      total_spent: d.total_spent,
      created_at: d.created_at
    })))
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    logger.error('Export users error:', error)
    return NextResponse.json({ success: false, error: 'Failed to export users' }, { status: 500 })
  }
}

