export type EntityId = string
export type Timestamp = string
export type SortOrder = 'asc' | 'desc'

export interface BaseEntity {
  id: EntityId
  created_at: Timestamp
  updated_at?: Timestamp
}

export interface UserOwned extends BaseEntity {
  user_id: EntityId
}

export interface StoreOwned extends BaseEntity {
  store_id: EntityId
}

export interface PaginationInfo {
  total: number
  limit: number
  offset: number
}

export interface ListResult<T> extends PaginationInfo {
  data: T[]
}

export interface FilterParams {
  search?: string
  status?: string
  sortBy?: string
  sortOrder?: SortOrder
}

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled'
export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'completed' | 'cancelled'
export type SubscriptionStatus = 'active' | 'trial' | 'expired' | 'cancelled'
