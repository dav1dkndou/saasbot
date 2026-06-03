import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase'
import { serverCache } from '@/lib/server-cache'

const RESERVATION_TIMEOUT_MINUTES = 6
const TABLE_PRODUCT_ACCOUNTS = 'product_accounts'
const STATUS_AVAILABLE = 'available'
const STATUS_RESERVED = 'reserved'
const STATUS_USED = 'used'

const ERROR_DATABASE = 'Database error'
const ERROR_SYSTEM = 'System error'
const ERROR_NO_IDENTIFIER = 'No identifier provided'
const ERROR_RESERVE_FAILED = 'Failed to reserve accounts'
const ERROR_RELEASE_EXPIRED_FAILED = 'Failed to release expired reservations'
const ERROR_CONFIRM_FAILED = 'Failed to confirm reservation'

interface ReserveStockParams {
  productId: string
  variantId?: string | null
  quantity: number
  telegramUserId: number
  orderId?: string
}

interface ReserveStockResult {
  success: boolean
  reservedAccountIds: string[]
  error?: string
}

interface ReleaseStockParams {
  accountIds?: string[]
  telegramUserId?: number
  orderId?: string
}

interface ReleaseStockResult {
  success: boolean
  releasedCount: number
  error?: string
}

interface CheckAvailableStockParams {
  productId: string
  variantId?: string | null
}

interface CheckAvailableStockResult {
  available: number
  reserved: number
  total: number
}

interface ReservationNote {
  reserved_by: number
  reserved_at: string
  expires_at: string
  order_id: string | null
}

type ProductAccountRow = {
  id: string
  product_id: string
  notes?: unknown
  status?: string
}

class StockReservationService {
  private nowIso(): string {
    return new Date().toISOString()
  }

  private buildExpiryDate(): Date {
    const reservationExpiry = new Date()
    reservationExpiry.setMinutes(
      reservationExpiry.getMinutes() + RESERVATION_TIMEOUT_MINUTES
    )
    return reservationExpiry
  }

  private parseNotes(notes: unknown): Record<string, unknown> | null {
    if (!notes) {
      return null
    }

    if (typeof notes === 'string') {
      return JSON.parse(notes) as Record<string, unknown>
    }

    if (typeof notes === 'object') {
      return notes as Record<string, unknown>
    }

    return null
  }

  private isExpiredReservation(notes: unknown, nowIso: string): boolean {
    try {
      const parsedNotes = this.parseNotes(notes)
      if (!parsedNotes?.expires_at) {
        return true
      }

      return new Date(String(parsedNotes.expires_at)) < new Date(nowIso)
    } catch {
      return true
    }
  }

  private buildReservationNotes(
    telegramUserId: number,
    orderId: string | undefined,
    expiresAt: string
  ): string {
    const note: ReservationNote = {
      reserved_by: telegramUserId,
      reserved_at: this.nowIso(),
      expires_at: expiresAt,
      order_id: orderId || null
    }
    return JSON.stringify(note)
  }

  async reserveStock(params: ReserveStockParams): Promise<ReserveStockResult> {
    const { productId, variantId, quantity, telegramUserId, orderId } = params
    const supabase = createServiceRoleSupabase()

    logger.dev('[StockReservation] Reserving stock:', {
      productId,
      variantId,
      quantity,
      telegramUserId,
      orderId
    })

    try {
      let query = supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .select('id')
        .eq('product_id', productId)
        .eq('status', STATUS_AVAILABLE)
        .or(`expired_date.is.null,expired_date.gt.${this.nowIso()}`)
        .order('created_at', { ascending: true })
        .limit(quantity)

      if (variantId) {
        query = query.eq('variant_id', variantId)
      }

      const { data: availableAccounts, error: selectError } = await query

      if (selectError) {
        console.error('[StockReservation] Select error:', selectError)
        return { success: false, reservedAccountIds: [], error: ERROR_DATABASE }
      }

      if (!availableAccounts || availableAccounts.length < quantity) {
        logger.dev('[StockReservation] Insufficient stock:', {
          requested: quantity,
          available: availableAccounts?.length || 0
        })
        return {
          success: false,
          reservedAccountIds: [],
          error: `Stok tidak mencukupi. Tersedia: ${availableAccounts?.length || 0}, Dibutuhkan: ${quantity}`
        }
      }

      const accountIds = availableAccounts.map(a => a.id)
      const reservationExpiry = this.buildExpiryDate()

      const { error: updateError } = await supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .update({
          status: STATUS_RESERVED,
          notes: this.buildReservationNotes(
            telegramUserId,
            orderId,
            reservationExpiry.toISOString()
          )
        })
        .in('id', accountIds)
        .eq('status', STATUS_AVAILABLE)

      if (updateError) {
        console.error('[StockReservation] Update error:', updateError)
        return { success: false, reservedAccountIds: [], error: ERROR_RESERVE_FAILED }
      }

      logger.dev('[StockReservation] Reserved successfully:', {
        count: accountIds.length,
        accountIds,
        expiresAt: reservationExpiry.toISOString()
      })

      await this.invalidateStockCache(productId)

      return { success: true, reservedAccountIds: accountIds }
    } catch (error) {
      console.error('[StockReservation] Exception:', error)
      return { success: false, reservedAccountIds: [], error: ERROR_SYSTEM }
    }
  }

  async releaseStock(params: ReleaseStockParams): Promise<ReleaseStockResult> {
    const { accountIds, telegramUserId, orderId } = params
    const supabase = createServiceRoleSupabase()

    logger.dev('[StockReservation] Releasing stock:', params)

    try {
      let query = supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .update({
          status: STATUS_AVAILABLE,
          notes: null
        })
        .eq('status', STATUS_RESERVED)

      if (accountIds && accountIds.length > 0) {
        query = query.in('id', accountIds)
      } else if (telegramUserId) {
        query = query.filter('notes', 'cs', `"reserved_by":${telegramUserId}`)
      } else if (orderId) {
        query = query.filter('notes', 'cs', `"order_id":"${orderId}"`)
      } else {
        return { success: false, releasedCount: 0, error: ERROR_NO_IDENTIFIER }
      }

      const { data, error } = await query.select('id, product_id')

      if (error) {
        console.error('[StockReservation] Release error:', error)
        return { success: false, releasedCount: 0, error: ERROR_DATABASE }
      }

      const releasedCount = data?.length || 0
      logger.dev('[StockReservation] Released:', releasedCount)

      if (data && data.length > 0) {
        const productIds = [...new Set(data.map(a => a.product_id))]
        for (const productId of productIds) {
          await this.invalidateStockCache(productId)
        }
      }

      return { success: true, releasedCount }
    } catch (error) {
      console.error('[StockReservation] Exception:', error)
      return { success: false, releasedCount: 0, error: ERROR_SYSTEM }
    }
  }

  async releaseExpiredReservations(): Promise<ReleaseStockResult> {
    const supabase = createServiceRoleSupabase()
    const now = this.nowIso()

    logger.dev('[StockReservation] Releasing expired reservations')

    try {
      const { data: reservedAccounts, error: selectError } = await supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .select('id, product_id, notes')
        .eq('status', STATUS_RESERVED)

      if (selectError) {
        console.error('[StockReservation] Select error:', selectError)
        return { success: false, releasedCount: 0, error: ERROR_DATABASE }
      }

      if (!reservedAccounts || reservedAccounts.length === 0) {
        return { success: true, releasedCount: 0 }
      }

      const expiredAccountIds: string[] = []
      const affectedProductIds = new Set<string>()

      for (const account of reservedAccounts as ProductAccountRow[]) {
        if (this.isExpiredReservation(account.notes, now)) {
          expiredAccountIds.push(account.id)
          affectedProductIds.add(account.product_id)
        }
      }

      if (expiredAccountIds.length === 0) {
        return { success: true, releasedCount: 0 }
      }

      const { error: updateError } = await supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .update({
          status: STATUS_AVAILABLE,
          notes: null
        })
        .in('id', expiredAccountIds)

      if (updateError) {
        console.error('[StockReservation] Update error:', updateError)
        return { success: false, releasedCount: 0, error: ERROR_RELEASE_EXPIRED_FAILED }
      }

      logger.dev('[StockReservation] Released expired:', {
        count: expiredAccountIds.length,
        accountIds: expiredAccountIds
      })

      for (const productId of affectedProductIds) {
        await this.invalidateStockCache(productId)
      }

      return { success: true, releasedCount: expiredAccountIds.length }
    } catch (error) {
      console.error('[StockReservation] Exception:', error)
      return { success: false, releasedCount: 0, error: ERROR_SYSTEM }
    }
  }

  async confirmReservation(accountIds: string[], orderId: string): Promise<{ success: boolean; error?: string }> {
    const supabase = createServiceRoleSupabase()

    logger.dev('[StockReservation] Confirming reservation:', { accountIds, orderId })

    try {
      const { error } = await supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .update({
          status: STATUS_USED,
          order_id: orderId,
          used_at: this.nowIso(),
          notes: null
        })
        .in('id', accountIds)
        .eq('status', STATUS_RESERVED)

      if (error) {
        console.error('[StockReservation] Confirm error:', error)
        return { success: false, error: ERROR_CONFIRM_FAILED }
      }

      logger.dev('[StockReservation] Confirmed:', accountIds.length)
      return { success: true }
    } catch (error) {
      console.error('[StockReservation] Exception:', error)
      return { success: false, error: ERROR_SYSTEM }
    }
  }

  async getAvailableStock(params: CheckAvailableStockParams): Promise<CheckAvailableStockResult> {
    const { productId, variantId } = params
    const supabase = createServiceRoleSupabase()

    try {
      await this.releaseExpiredReservations()

      let baseQuery = supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .select('status', { count: 'exact' })
        .eq('product_id', productId)
        .or(`expired_date.is.null,expired_date.gt.${this.nowIso()}`)

      if (variantId) {
        baseQuery = baseQuery.eq('variant_id', variantId)
      }

      const { data, count } = await baseQuery

      if (!data) {
        return { available: 0, reserved: 0, total: 0 }
      }

      const available = data.filter(a => a.status === STATUS_AVAILABLE).length
      const reserved = data.filter(a => a.status === STATUS_RESERVED).length

      return {
        available,
        reserved,
        total: count || data.length
      }
    } catch (error) {
      console.error('[StockReservation] getAvailableStock error:', error)
      return { available: 0, reserved: 0, total: 0 }
    }
  }

  async getReservedAccountsByUser(telegramUserId: number, productId: string, variantId?: string | null): Promise<string[]> {
    const supabase = createServiceRoleSupabase()

    try {
      let query = supabase
        .from(TABLE_PRODUCT_ACCOUNTS)
        .select('id, notes')
        .eq('product_id', productId)
        .eq('status', STATUS_RESERVED)

      if (variantId) {
        query = query.eq('variant_id', variantId)
      }

      const { data } = await query

      if (!data) return []

      const userReservedIds: string[] = []
      for (const account of data) {
        try {
          const notes = this.parseNotes(account.notes)
          if (notes?.reserved_by === telegramUserId) {
            userReservedIds.push(account.id)
          }
        } catch {
          continue
        }
      }

      return userReservedIds
    } catch (error) {
      console.error('[StockReservation] getReservedAccountsByUser error:', error)
      return []
    }
  }

  private async invalidateStockCache(_productId: string): Promise<void> {
    try {
      await serverCache.deletePattern(`stock:*`)
      await serverCache.deletePattern(`variants:*`)
    } catch (error) {
      console.warn('[StockReservation] Cache invalidation failed:', error)
    }
  }
}

export const stockReservationService = new StockReservationService()
