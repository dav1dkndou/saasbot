import { createServiceRoleSupabase } from '@/lib/supabase'
import { NotFoundError } from '@/features/common'
import { botsService } from '@/services/bots'
import type {
  CustomerOrderData,
  DashboardAnalytics,
  OrderAmountData,
  OrderData,
  ProductData,
  WeeklyDataPoint,
} from './types'

const PAID_PAYMENT_STATUS = 'paid'
const ACTIVE_PRODUCT_STATUS = 'active'
const WEEKLY_WINDOW_DAYS = 7
const RECENT_ORDERS_LIMIT = 30

type QueryResult<T> = {
  data: T[] | null
}

export class AnalyticsService {
  private supabase = createServiceRoleSupabase()

  private getDateOnly(input: Date): string {
    return input.toISOString().split('T')[0]
  }

  private getTodayIsoDate(): string {
    return this.getDateOnly(new Date())
  }

  private sumOrderRevenue(orders: Array<{ total_amount: number }>): number {
    return orders.reduce((sum, order) => sum + Number(order.total_amount), 0)
  }

  private getUniqueCustomerIds(customerOrders: CustomerOrderData[]): string[] {
    return [...new Set(customerOrders.map((order) => order.customer_id).filter(Boolean))]
  }

  private getSettledData<T>(result: PromiseSettledResult<QueryResult<T>>): T[] {
    if (result.status !== 'fulfilled') {
      return []
    }

    return result.value.data || []
  }

  private buildWeeklyData(recentOrders: OrderData[]): WeeklyDataPoint[] {
    const weeklyData: WeeklyDataPoint[] = []

    for (let i = WEEKLY_WINDOW_DAYS - 1; i >= 0; i--) {
      const date = new Date()
      date.setDate(date.getDate() - i)
      const dateStr = this.getDateOnly(date)

      const dayOrders = recentOrders.filter((order) => order.created_at.startsWith(dateStr))

      weeklyData.push({
        date: dateStr,
        orders: dayOrders.length,
        revenue: this.sumOrderRevenue(dayOrders),
      })
    }

    return weeklyData
  }

  private buildSummary(totalRevenue: number, totalOrders: number, totalCustomers: number) {
    return {
      averageOrderValue: totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0,
      conversionRate: totalCustomers > 0 ? Math.round((totalOrders / totalCustomers) * 100) : 0,
    }
  }

  async getDashboardAnalytics(botToken: string): Promise<DashboardAnalytics> {
    const result = await botsService.validateBotAccess(botToken)

    if (!result.success || !result.data) {
      throw new NotFoundError('Bot')
    }

    const { storeIds } = result.data

    if (storeIds.length === 0) {
      throw new NotFoundError('No stores found for this bot')
    }

    const today = this.getTodayIsoDate()

    const [totalOrdersResult, todayOrdersResult, customerOrdersResult, productsResult] =
      await Promise.allSettled([
        this.supabase
          .from('orders')
          .select('id, total_amount, created_at')
          .in('store_id', storeIds)
          .eq('payment_status', PAID_PAYMENT_STATUS),
        this.supabase
          .from('orders')
          .select('id, total_amount')
          .in('store_id', storeIds)
          .eq('payment_status', PAID_PAYMENT_STATUS)
          .gte('created_at', today),
        this.supabase
          .from('orders')
          .select('customer_id')
          .in('store_id', storeIds)
          .not('customer_id', 'is', null),
        this.supabase
          .from('products')
          .select('id')
          .in('store_id', storeIds)
          .eq('status', ACTIVE_PRODUCT_STATUS),
      ])

    const totalOrdersData = this.getSettledData<OrderData>(totalOrdersResult)
    const todayOrdersData = this.getSettledData<OrderAmountData>(todayOrdersResult)
    const customerOrdersData = this.getSettledData<CustomerOrderData>(customerOrdersResult)
    const productsData = this.getSettledData<ProductData>(productsResult)

    const uniqueCustomerIds = this.getUniqueCustomerIds(customerOrdersData)

    const totalOrders = totalOrdersData.length
    const totalRevenue = this.sumOrderRevenue(totalOrdersData)

    const todayOrders = todayOrdersData.length
    const todayRevenue = this.sumOrderRevenue(todayOrdersData)

    const totalCustomers = uniqueCustomerIds.length
    const totalProducts = productsData.length

    const { data: recentOrders } = await this.supabase
      .from('orders')
      .select('created_at, total_amount')
      .in('store_id', storeIds)
      .eq('payment_status', PAID_PAYMENT_STATUS)
      .order('created_at', { ascending: false })
      .limit(RECENT_ORDERS_LIMIT)

    const weeklyData = this.buildWeeklyData((recentOrders || []) as OrderData[])

    return {
      totalRevenue,
      totalOrders,
      totalCustomers,
      totalProducts,
      todayRevenue,
      todayOrders,
      weeklyData,
      summary: this.buildSummary(totalRevenue, totalOrders, totalCustomers),
    }
  }
}

export const analyticsService = new AnalyticsService()
