export interface CustomerApiResponseBase {
  success: boolean
  error?: string
}

export interface CustomerOptionalDataResponse<T> extends CustomerApiResponseBase {
  data?: T
}

export type CustomerUpdatePayload = Record<string, unknown>

export interface CustomerBalanceData {
  customer_id: string
  balance: number
  total_spent: number
  total_orders: number
}

export type CustomerBalanceResponse = CustomerOptionalDataResponse<CustomerBalanceData>

export interface CustomerUpdateResponse extends CustomerOptionalDataResponse<CustomerUpdatePayload> {
  message?: string
}

export interface SyncCustomersResponse extends CustomerApiResponseBase {
  synced_customers?: number
}

export type SendMessageResponse = CustomerApiResponseBase
