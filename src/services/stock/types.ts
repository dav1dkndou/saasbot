export type SortOrder = 'asc' | 'desc'
export type StockSortBy =
  | 'email'
  | 'status'
  | 'expired_date'
  | 'created_at'
  | 'used_at'
  | 'product'
  | 'variant'
export type StockStatus = 'available' | 'used' | 'expired' | 'reserved'
export type IsoDateTimeString = string

export interface StockFilters {
  storeId?: string
  productId?: string
  variantId?: string
  status?: string
  search?: string
  sortBy?: StockSortBy
  sortOrder?: SortOrder
}

export interface StockPagination {
  page: number
  limit: number
}

export interface StockStats {
  total: number
  available: number
  used: number
  expired: number
  reserved: number
}

export interface StockPaginationResult {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface ProductAccount {
  id: string
  product_id: string
  variant_id: string
  email: string
  password: string
  status: StockStatus
  expired_date?: IsoDateTimeString
  order_id?: string
  created_at: IsoDateTimeString
  updated_at: IsoDateTimeString
  products?: ProductAccountProduct
  product_variants?: ProductAccountVariant
}

export interface ProductAccountStore {
  user_id: string
}

export interface ProductAccountProduct {
  id: string
  name: string
  store_id: string
  stores?: ProductAccountStore
}

export interface ProductAccountVariant {
  id: string
  name: string
}

export interface ImportAccountEntry {
  email: string
  password: string
}

export interface GetStockParams {
  userId: string
  pagination: StockPagination
  filters: StockFilters
  skipCache?: boolean
}

export interface GetStockResult {
  success: boolean
  data: ProductAccount[]
  stats: StockStats
  pagination: StockPaginationResult
}

export interface ImportAccountsParams {
  userId: string
  variantId: string
  accounts: ImportAccountEntry[]
  expiredDate?: IsoDateTimeString
  note?: string
}

export interface ImportAccountsResult {
  success: boolean
  data: {
    imported: number
  }
}

export interface DeleteAccountsParams {
  userId: string
  ids: string[]
}

export interface DeleteAccountsResult {
  success: boolean
  message: string
  deleted: number
}
