import { createServiceRoleSupabase } from '@/lib/supabase'
import { NotFoundError, ValidationError, PaginationParams } from '@/features/common'
import { botsService } from '@/services/bots'
import { createTelegramBot } from '@/lib/telegram'

const TABLE_ORDERS = 'orders'
const TABLE_CUSTOMERS = 'customers'
const ERROR_FETCH_ORDERS = 'Failed to fetch orders'
const ERROR_CANCEL_ORDER = 'Failed to cancel order'
const STATUS_PAID = 'paid'
const STATUS_CONFIRMED = 'confirmed'
const STATUS_CANCELLED = 'cancelled'
const ORDER_SELECT_WITH_ITEMS = `
  *,
  order_items (
    *,
    products (*)
  )
`

export interface Order {
  id: string
  store_id: string
  customer_id: string | null
  telegram_user_id: number
  order_id: string
  total_amount: number
  payment_status: string
  status: string
  payment_method: string | null
  created_at: string
  updated_at: string
  order_items?: OrderItem[]
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string
  quantity: number
  price: number
  products?: Record<string, unknown>
}

export interface OrderListResult {
  data: Order[]
  total: number
  limit: number
  offset: number
}

export interface ConfirmPaymentParams {
  orderId: string
  telegramUserId: number
  botToken?: string
}

export interface SendReminderParams {
  orderId: string
  telegramUserId: number
  botToken: string
}

export class OrdersService {
  private supabase = createServiceRoleSupabase()

  private nowIso(): string {
    return new Date().toISOString()
  }

  private async getStoreIdsByBotToken(botToken: string): Promise<string[]> {
    const result = await botsService.validateBotAccess(botToken)

    if (!result.success || !result.data) {
      throw new NotFoundError('Bot')
    }

    if (result.data.storeIds.length === 0) {
      throw new NotFoundError('No stores found for this bot')
    }

    return result.data.storeIds
  }

  private async getOrdersCountByStoreIds(storeIds: string[]): Promise<number> {
    const { count } = await this.supabase
      .from(TABLE_ORDERS)
      .select('id', { count: 'exact', head: true })
      .in('store_id', storeIds)

    return count || 0
  }

  async getOrdersByBotToken(
    botToken: string,
    pagination: PaginationParams
  ): Promise<OrderListResult> {
    const storeIds = await this.getStoreIdsByBotToken(botToken)

    const { data: orders, error: ordersError } = await this.supabase
      .from(TABLE_ORDERS)
      .select(ORDER_SELECT_WITH_ITEMS)
      .in('store_id', storeIds)
      .order('created_at', { ascending: false })
      .range(pagination.offset, pagination.offset + pagination.limit - 1)

    if (ordersError) {
      console.error('[OrderService] Error fetching orders:', ordersError)
      throw new Error(ERROR_FETCH_ORDERS)
    }

    const count = await this.getOrdersCountByStoreIds(storeIds)

    return {
      data: orders || [],
      total: count,
      limit: pagination.limit,
      offset: pagination.offset,
    }
  }

  async getOrdersByTelegramId(telegramId: number): Promise<Order[]> {
    const { data: orders, error } = await this.supabase
      .from(TABLE_ORDERS)
      .select(ORDER_SELECT_WITH_ITEMS)
      .eq('telegram_user_id', telegramId)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('[OrderService] Error fetching orders:', error)
      throw new Error(ERROR_FETCH_ORDERS)
    }

    return orders || []
  }

  async getOrderById(orderId: string): Promise<Order> {
    const { data: order, error } = await this.supabase
      .from(TABLE_ORDERS)
      .select(ORDER_SELECT_WITH_ITEMS)
      .eq('id', orderId)
      .single()

    if (error || !order) {
      throw new NotFoundError('Order')
    }

    return order
  }

  async confirmPayment(params: ConfirmPaymentParams): Promise<void> {
    const { orderId, telegramUserId, botToken } = params

    if (!orderId) {
      throw new ValidationError('Order ID is required')
    }

    const { data: order, error: updateError } = await this.supabase
      .from(TABLE_ORDERS)
      .update({
        payment_status: STATUS_PAID,
        status: STATUS_CONFIRMED,
        updated_at: this.nowIso(),
      })
      .eq('id', orderId)
      .select()
      .single()

    if (updateError || !order) {
      throw new NotFoundError('Order')
    }

    await this.updateCustomerStats(telegramUserId)

    if (botToken) {
      try {
        const bot = createTelegramBot({ token: botToken })
        await bot.sendOrderConfirmation(telegramUserId, order)
      } catch (botError) {
        console.error('[OrderService] Failed to send telegram confirmation:', botError)
      }
    }
  }

  async sendReminder(params: SendReminderParams): Promise<void> {
    const { orderId, telegramUserId, botToken } = params

    if (!botToken) {
      throw new ValidationError('Bot token is required for reminder')
    }

    const order = await this.getOrderById(orderId)

    const bot = createTelegramBot({ token: botToken })
    await bot.sendPaymentReminder(telegramUserId, order)
  }

  async cancelOrder(orderId: string): Promise<void> {
    const { error } = await this.supabase
      .from(TABLE_ORDERS)
      .update({
        status: STATUS_CANCELLED,
        payment_status: STATUS_CANCELLED,
        updated_at: this.nowIso(),
      })
      .eq('id', orderId)

    if (error) {
      console.error('[OrderService] Error cancelling order:', error)
      throw new Error(ERROR_CANCEL_ORDER)
    }
  }

  private async updateCustomerStats(telegramUserId: number): Promise<void> {
    const { data: customerStats } = await this.supabase
      .from(TABLE_ORDERS)
      .select('total_amount')
      .eq('telegram_user_id', telegramUserId)
      .eq('payment_status', STATUS_PAID)

    const totalOrders = customerStats?.length || 0
    const totalSpent = customerStats?.reduce(
      (sum, order) => sum + Number(order.total_amount),
      0
    ) || 0

    await this.supabase
      .from(TABLE_CUSTOMERS)
      .update({
        total_orders: totalOrders,
        total_spent: totalSpent,
        last_interaction: this.nowIso(),
      })
      .eq('telegram_id', telegramUserId)
  }
}

export const orderServerService = new OrdersService()
export const ordersService = new OrdersService()
