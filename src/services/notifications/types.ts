export type NotificationType = 'success' | 'error' | 'warning' | 'info'
export type NotificationCategory = 'payment' | 'order' | 'customer' | 'system'
export type IsoDateTimeString = string
export type OptionalText = string | undefined

export interface OrderItemProductInfo {
  name: string
}

export interface OrderItemWithProduct {
  id: string
  products?: OrderItemProductInfo | OrderItemProductInfo[]
}

export interface OrderStoreInfo {
  user_id: string
}

export interface OrderCustomerInfo {
  first_name?: OptionalText
  last_name?: OptionalText
  username?: OptionalText
  telegram_id?: OptionalText
  created_at?: OptionalText
}

export interface NotificationMetadata {
  order_id?: string
  customer_name?: string
  amount?: number
  status?: string
  payment_status?: string
  withdrawal_id?: string
  reference?: string
  customer_id?: string
  first_order_id?: string
}

export interface Notification {
  id: string
  type: NotificationType
  title: string
  message: string
  timestamp: IsoDateTimeString
  category: NotificationCategory
  metadata: NotificationMetadata
  actionUrl: string
}

export interface GetNotificationsParams {
  userId: string
  limit?: number
  since?: IsoDateTimeString | null
}

export interface NotificationsResponse {
  success: boolean
  notifications: Notification[]
  total: number
  timestamp: IsoDateTimeString
}

export interface OrderWithDetails {
  id: string
  total_amount: number
  status: string
  payment_status: string
  created_at: IsoDateTimeString
  updated_at: IsoDateTimeString
  telegram_user_id?: OptionalText
  customer_telegram_id?: OptionalText
  order_items?: OrderItemWithProduct[]
  stores?: OrderStoreInfo
  customers?: OrderCustomerInfo
}

export interface WithdrawalWithDetails {
  id: string
  amount: number
  status: string
  created_at: IsoDateTimeString
  updated_at: IsoDateTimeString
  processed_at?: OptionalText
  completed_at?: OptionalText
  reference_number?: OptionalText
  rejection_reason?: OptionalText
}
