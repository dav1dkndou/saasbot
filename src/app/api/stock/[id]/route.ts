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
  NotFoundError,
  ValidationError,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type AccountStatus = 'available' | 'used' | 'reserved' | 'expired'

type AccountRelation = {
  name?: string | null
  stores?: {
    user_id?: string | null
  } | null
}

type VariantRelation = {
  name?: string | null
}

type AccountRow = {
  id: string
  email: string
  password: string
  status: string
  expired_date: string | null
  products?: AccountRelation | AccountRelation[] | null
  product_variants?: VariantRelation | VariantRelation[] | null
}

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

const ACCOUNT_CACHE_TTL_MS = 20_000
const accountCache = new Map<string, CacheEntry<AccountRow | null>>()
const inFlight = new Map<string, Promise<unknown>>()

const validStatuses: AccountStatus[] = ['available', 'used', 'reserved', 'expired']

const getCachedAccount = (id: string): AccountRow | null | undefined => {
  const entry = accountCache.get(id)
  if (!entry) {
    return undefined
  }
  if (entry.expiresAt <= Date.now()) {
    accountCache.delete(id)
    return undefined
  }
  return entry.data
}

const setCachedAccount = (id: string, data: AccountRow | null): void => {
  accountCache.set(id, {
    data,
    expiresAt: Date.now() + ACCOUNT_CACHE_TTL_MS,
  })
}

const invalidateAccountCache = (id: string): void => {
  accountCache.delete(id)
}

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlight.get(key)
  if (current) {
    return current as Promise<T>
  }

  const pending = loader().finally(() => {
    inFlight.delete(key)
  })

  inFlight.set(key, pending as Promise<unknown>)
  return pending
}

const getRelationName = (value: AccountRow['products'] | AccountRow['product_variants']): string | null => {
  if (Array.isArray(value)) {
    return (value[0] as { name?: string | null } | undefined)?.name || null
  }
  return (value as { name?: string | null } | null)?.name || null
}

const getStoreUserId = (products: AccountRow['products']): string | null => {
  if (Array.isArray(products)) {
    return products[0]?.stores?.user_id || null
  }
  return products?.stores?.user_id || null
}

const getAccountByIdCached = async (
  supabaseAdmin: ReturnType<typeof createServiceRoleSupabase>,
  id: string,
  forceRefresh = false,
): Promise<AccountRow | null> => {
  if (!forceRefresh) {
    const cached = getCachedAccount(id)
    if (cached !== undefined) {
      return cached
    }
  }

  return withInFlight(`stock-account:${id}`, async () => {
    if (!forceRefresh) {
      const existing = getCachedAccount(id)
      if (existing !== undefined) {
        return existing
      }
    }

    const { data, error } = await supabaseAdmin
      .from('product_accounts')
      .select('id, email, password, status, expired_date, products!inner(name, stores!inner(user_id)), product_variants(name)')
      .eq('id', id)
      .single()

    const account = !error && data ? (data as AccountRow) : null
    setCachedAccount(id, account)
    return account
  })
}

export const PATCH = withErrorHandler(
  async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const supabase = await createServerSupabase()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      throw new AuthenticationError('Unauthorized')
    }

    const { id } = await params
    const body = await parseBody<{
      email: string
      password?: string
      status?: string
      expired_date?: string | null
    }>(request)

    validateRequired(body, ['email'])

    if (body.status && !validStatuses.includes(body.status as AccountStatus)) {
      throw new ValidationError('Invalid status')
    }

    const supabaseAdmin = createServiceRoleSupabase()
    const account = await getAccountByIdCached(supabaseAdmin, id)

    if (!account) {
      throw new NotFoundError('Account')
    }

    if (getStoreUserId(account.products) !== user.id) {
      return errorResponse('Unauthorized', 403)
    }

    const updateData: Record<string, unknown> = {
      email: body.email,
      password: body.password || '',
    }

    if (body.status) {
      updateData.status = body.status
    }

    if (body.expired_date !== undefined) {
      updateData.expired_date = body.expired_date || null
    }

    const { error: updateError } = await supabaseAdmin
      .from('product_accounts')
      .update(updateData)
      .eq('id', id)

    if (updateError) {
      throw new Error('Failed to update account')
    }

    invalidateAccountCache(id)

    await logActivityFromRequest(request, {
      user_id: user.id,
      action: ActivityTypes.STOCK_UPDATE,
      resource_type: ResourceTypes.STOCK,
      resource_id: id,
      description: `Updated stock item: ${account.email}`,
      metadata: {
        account_id: id,
        email: account.email,
        product: getRelationName(account.products),
        variant: getRelationName(account.product_variants),
        original: {
          email: account.email,
          password: account.password,
          status: account.status,
          expired_date: account.expired_date,
        },
        changes: updateData,
      },
    })

    return successResponse({ message: 'Account updated' })
  },
)
