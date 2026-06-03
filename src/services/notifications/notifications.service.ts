import { logger } from '@/lib/logger'
import { createServiceRoleSupabase } from '@/lib/supabase'
import type {
  Notification,
  NotificationType,
  NotificationCategory,
  GetNotificationsParams,
  NotificationsResponse,
  OrderWithDetails,
  WithdrawalWithDetails,
} from './types'

const HOURS_24_MS = 24 * 60 * 60 * 1000
const DEFAULT_NOTIFICATION_LIMIT = 20
const WITHDRAWAL_LIMIT = 10
const NEW_CUSTOMER_LIMIT = 5
const DEFAULT_PRODUCT_NAME = 'Produk Digital'

const STATUS_PAID = 'paid'
const STATUS_CONFIRMED = 'confirmed'
const STATUS_FAILED = 'failed'
const STATUS_CANCELLED = 'cancelled'
const STATUS_DELIVERED = 'delivered'
const STATUS_COMPLETED = 'completed'
const STATUS_PROCESSING = 'processing'

const CATEGORY_ORDER: NotificationCategory = 'order'
const CATEGORY_PAYMENT: NotificationCategory = 'payment'
const CATEGORY_CUSTOMER: NotificationCategory = 'customer'

class NotificationsService {
  private nowIso(): string {
    return new Date().toISOString()
  }

  private getCutoffTime(since?: string | null): string {
    return since || new Date(Date.now() - HOURS_24_MS).toISOString()
  }

  private formatCurrency(amount: number): string {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
    }).format(amount)
  }

  private getCustomerName(order: OrderWithDetails): string {
    const customer = order.customers
    if (customer?.first_name) {
      return `${customer.first_name} ${customer.last_name || ''}`.trim()
    }
    if (customer?.username) {
      return customer.username
    }
    const userId = order.telegram_user_id || order.customer_telegram_id
    return `User ${String(userId).slice(-4)}`
  }

  private getTransactionStatus(
    transaction: OrderWithDetails
  ): 'pending' | 'completed' | 'cancelled' | 'failed' {
    if (
      transaction.payment_status === STATUS_PAID ||
      transaction.payment_status === STATUS_CONFIRMED
    ) {
      return STATUS_COMPLETED
    }
    if (
      transaction.payment_status === STATUS_FAILED ||
      transaction.status === STATUS_CANCELLED
    ) {
      return transaction.payment_status === STATUS_FAILED
        ? STATUS_FAILED
        : STATUS_CANCELLED
    }
    if (
      transaction.status === STATUS_DELIVERED ||
      transaction.status === STATUS_COMPLETED
    ) {
      return STATUS_COMPLETED
    }
    if (
      transaction.status === STATUS_PROCESSING ||
      transaction.status === STATUS_CONFIRMED
    ) {
      return 'pending'
    }
    return 'pending'
  }

  private getProductName(order: OrderWithDetails): string {
    const products = order.order_items?.[0]?.products
    if (!products) {
      return DEFAULT_PRODUCT_NAME
    }

    if (Array.isArray(products)) {
      return products[0]?.name || DEFAULT_PRODUCT_NAME
    }

    return products.name || DEFAULT_PRODUCT_NAME
  }

  private createOrderNotification(
    order: OrderWithDetails,
    customerName: string,
    productName: string,
    amount: string
  ): Notification {
    const { type, title, message, category } = this.getOrderNotificationData(
      order,
      customerName,
      productName,
      amount
    )

    return {
      id: `order-${order.id}`,
      type,
      title,
      message,
      timestamp: order.created_at,
      category,
      metadata: {
        order_id: order.id,
        customer_name: customerName,
        amount: order.total_amount,
        status: order.status,
        payment_status: order.payment_status,
      },
      actionUrl: '/dashboard/transactions',
    }
  }

  private createWithdrawalNotification(
    withdrawal: WithdrawalWithDetails,
    amount: string
  ): Notification {
    const { type, title, message } = this.getWithdrawalNotificationData(
      withdrawal,
      amount
    )

    return {
      id: `withdrawal-${withdrawal.id}`,
      type,
      title,
      message,
      timestamp: withdrawal.updated_at,
      category: CATEGORY_PAYMENT,
      metadata: {
        withdrawal_id: withdrawal.id,
        amount: withdrawal.amount,
        status: withdrawal.status,
        reference: withdrawal.reference_number || undefined,
      },
      actionUrl: '/dashboard/withdrawals',
    }
  }

  private getOrderNotificationData(
    order: OrderWithDetails,
    customerName: string,
    productName: string,
    amount: string
  ): {
    type: NotificationType
    title: string
    message: string
    category: NotificationCategory
  } {
    const status = this.getTransactionStatus(order)

    switch (status) {
      case 'completed':
        return {
          type: 'success',
          title: 'Pembayaran Berhasil',
          message: `Pembayaran dari ${customerName} sebesar ${amount} telah dikonfirmasi untuk ${productName}`,
          category: CATEGORY_PAYMENT,
        }
      case 'pending':
        return {
          type: 'info',
          title: 'Order Baru Masuk',
          message: `${customerName} memesan ${productName} senilai ${amount}`,
          category: CATEGORY_ORDER,
        }
      case 'failed':
        return {
          type: 'error',
          title: 'Pembayaran Gagal',
          message: `Pembayaran dari ${customerName} sebesar ${amount} gagal diproses`,
          category: CATEGORY_ORDER,
        }
      case 'cancelled':
        return {
          type: 'warning',
          title: 'Order Dibatalkan',
          message: `Order dari ${customerName} sebesar ${amount} telah dibatalkan`,
          category: CATEGORY_ORDER,
        }
      default:
        return {
          type: 'info',
          title: 'Update Order',
          message: `Order dari ${customerName} sebesar ${amount} diperbarui`,
          category: CATEGORY_ORDER,
        }
    }
  }

  private getWithdrawalNotificationData(
    withdrawal: WithdrawalWithDetails,
    amount: string
  ): { type: NotificationType; title: string; message: string } {
    switch (withdrawal.status) {
      case 'approved':
        return {
          type: 'success',
          title: 'Withdrawal Disetujui',
          message: `Permintaan withdrawal Anda sebesar ${amount} telah disetujui dan sedang diproses`,
        }
      case 'completed':
        return {
          type: 'success',
          title: 'Withdrawal Selesai',
          message: `Withdrawal sebesar ${amount} telah berhasil ditransfer ke rekening Anda`,
        }
      case 'rejected':
        const reason = withdrawal.rejection_reason
          ? ` Alasan: ${withdrawal.rejection_reason}`
          : ''
        return {
          type: 'error',
          title: 'Withdrawal Ditolak',
          message: `Permintaan withdrawal sebesar ${amount} ditolak.${reason}`,
        }
      default:
        return {
          type: 'info',
          title: 'Update Withdrawal',
          message: `Status withdrawal sebesar ${amount} telah diperbarui`,
        }
    }
  }

  async getNotifications(
    params: GetNotificationsParams
  ): Promise<NotificationsResponse> {
    const { userId, limit = DEFAULT_NOTIFICATION_LIMIT, since } = params
    const supabase = createServiceRoleSupabase()

    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('user_id', userId)
      .single()

    if (!profile) {
      return {
        success: false,
        notifications: [],
        total: 0,
        timestamp: this.nowIso(),
      }
    }

    const notifications: Notification[] = []
    const cutoffTime = this.getCutoffTime(since)

    const { data: orders } = await supabase
      .from('orders')
      .select(
        `
        id, total_amount, status, payment_status, created_at, updated_at,
        telegram_user_id, customer_telegram_id,
        order_items(
          id,
          products(name)
        ),
        stores!inner(user_id),
        customers(first_name, last_name, username, telegram_id)
      `
      )
      .eq('stores.user_id', userId)
      .gte('created_at', cutoffTime)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (orders && orders.length > 0) {
      for (const order of orders) {
        const typedOrder = order as unknown as OrderWithDetails
        const customerName = this.getCustomerName(typedOrder)
        const productName = this.getProductName(typedOrder)
        const amount = this.formatCurrency(Number(order.total_amount || 0))

        notifications.push(
          this.createOrderNotification(
            typedOrder,
            customerName,
            productName,
            amount
          )
        )
      }
    }

    const { data: withdrawals } = await supabase
      .from('withdrawal_requests')
      .select(
        'id, amount, status, created_at, updated_at, processed_at, completed_at, reference_number, rejection_reason'
      )
      .eq('user_id', profile.id)
      .gte('updated_at', cutoffTime)
      .order('updated_at', { ascending: false })
      .limit(WITHDRAWAL_LIMIT)

    if (withdrawals && withdrawals.length > 0) {
      for (const withdrawal of withdrawals) {
        const amount = this.formatCurrency(Number(withdrawal.amount))
        notifications.push(
          this.createWithdrawalNotification(
            withdrawal as WithdrawalWithDetails,
            amount
          )
        )
      }
    }

    const { data: newCustomers } = await supabase
      .from('orders')
      .select(
        `
        id, created_at, telegram_user_id,
        customers(first_name, last_name, username, telegram_id, created_at),
        stores!inner(user_id)
      `
      )
      .eq('stores.user_id', userId)
      .eq('payment_status', STATUS_PAID)
      .gte('created_at', cutoffTime)
      .order('created_at', { ascending: false })
      .limit(NEW_CUSTOMER_LIMIT)

    if (newCustomers && newCustomers.length > 0) {
      const uniqueCustomers = new Map<string, Notification>()

      for (const order of newCustomers) {
        const customerId =
          order.telegram_user_id ||
          (order as { customer_telegram_id?: string }).customer_telegram_id
        if (customerId && !uniqueCustomers.has(customerId)) {
          const customerName = this.getCustomerName(
            order as unknown as OrderWithDetails
          )

          uniqueCustomers.set(customerId, {
            id: `new-customer-${customerId}`,
            type: 'info',
            title: 'Pelanggan Baru',
            message: `${customerName} baru saja melakukan pembelian pertama di toko Anda`,
            timestamp: order.created_at,
            category: CATEGORY_CUSTOMER,
            metadata: {
              customer_id: customerId,
              customer_name: customerName,
              first_order_id: order.id,
            },
            actionUrl: '/dashboard/customers',
          })
        }
      }

      notifications.push(...Array.from(uniqueCustomers.values()))
    }

    notifications.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )

    return {
      success: true,
      notifications: notifications.slice(0, limit),
      total: notifications.length,
      timestamp: this.nowIso(),
    }
  }

  async markAsRead(
    userId: string,
    notificationIds: string[]
  ): Promise<{ success: boolean }> {
    logger.dev(`Marking notifications as read for user ${userId}:`, notificationIds)
    return { success: true }
  }
}

export const notificationsService = new NotificationsService()
