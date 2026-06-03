export type IsoDateString = string
export type CurrencyAmount = number

export interface AnalyticsSummary {
  averageOrderValue: number
  conversionRate: number
}

export interface DashboardAnalytics {
  totalRevenue: CurrencyAmount
  totalOrders: number
  totalCustomers: number
  totalProducts: number
  todayRevenue: CurrencyAmount
  todayOrders: number
  weeklyData: WeeklyDataPoint[]
  summary: AnalyticsSummary
}

export interface WeeklyDataPoint {
  date: IsoDateString
  orders: number
  revenue: CurrencyAmount
}

export interface OrderData {
  total_amount: CurrencyAmount
  created_at: IsoDateString
}

export interface OrderAmountData {
  total_amount: CurrencyAmount
}

export interface CustomerOrderData {
  customer_id: string
}

export interface ProductData {
  id: string
}
