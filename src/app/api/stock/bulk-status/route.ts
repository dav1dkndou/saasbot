import { NextRequest } from 'next/server'
import { createServerSupabase, createServiceRoleSupabase } from '@/lib/supabase'
import { logActivityFromRequest, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import {
  withErrorHandler,
  successResponse,
  errorResponse,
  parseBody,
  validateRequired,
  AuthenticationError,
  ValidationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type AccountStatus = 'used' | 'reserved' | 'available' | 'expired'

type AccountAuditRow = {
  id: string
  email: string
  products?: { name?: string | null } | Array<{ name?: string | null }> | null
  product_variants?: { name?: string | null } | Array<{ name?: string | null }> | null
}

const validStatuses: AccountStatus[] = ['used', 'reserved', 'available', 'expired']

const getNestedName = (value: AccountAuditRow['products']): string | null => {
  if (Array.isArray(value)) {
    return value[0]?.name || null
  }
  return value?.name || null
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createServerSupabase()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    throw new AuthenticationError('Unauthorized')
  }

  const body = await parseBody<{ account_ids: string[]; status: string }>(request)
  validateRequired(body, ['account_ids', 'status'])

  if (!Array.isArray(body.account_ids) || body.account_ids.length === 0) {
    throw new ValidationError('account_ids must be a non-empty array')
  }

  if (!validStatuses.includes(body.status as AccountStatus)) {
    throw new ValidationError('Status tidak valid. Gunakan: available, used, reserved, atau expired')
  }

  const updateData: Record<string, unknown> = { status: body.status }

  if (body.status === 'used') {
    updateData.used_at = new Date().toISOString()
  } else {
    updateData.used_at = null
    if (body.status === 'available') {
      updateData.order_id = null
    }
  }

  const { error, count } = await supabase
    .from('product_accounts')
    .update(updateData)
    .in('id', body.account_ids)

  if (error) {
    if (error.code === '23514') {
      return errorResponse(
        'Status "used" membutuhkan order_id. Gunakan status "reserved" untuk menandai akun secara manual, atau proses melalui order.',
        400,
      )
    }
    throw new Error(error.message)
  }

  const supabaseAdmin = createServiceRoleSupabase()
  const { data: affectedAccounts } = await supabaseAdmin
    .from('product_accounts')
    .select('id, email, products:product_id(name), product_variants:variant_id(name)')
    .in('id', body.account_ids)

  const typedAccounts = (affectedAccounts || []) as AccountAuditRow[]
  const accountEmails = typedAccounts.map(a => a.email)

  await logActivityFromRequest(request, {
    user_id: user.id,
    action: ActivityTypes.STOCK_BULK_STATUS_CHANGE,
    resource_type: ResourceTypes.STOCK,
    description: `Changed status of ${body.account_ids.length} items to "${body.status}"`,
    metadata: {
      account_ids: body.account_ids,
      affected_emails: accountEmails,
      accounts: typedAccounts.map(a => ({
        id: a.id,
        email: a.email,
        product: getNestedName(a.products),
        variant: getNestedName(a.product_variants),
      })),
      new_status: body.status,
      count: body.account_ids.length,
    },
  })

  return successResponse({
    updated: count || body.account_ids.length,
  })
})
