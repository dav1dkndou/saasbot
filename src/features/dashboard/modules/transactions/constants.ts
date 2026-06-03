import type { DateRangeValue, TransactionSortValue, TransactionStatusFilter } from './types'

type Option<TValue extends string> = {
  value: TValue
  label: string
}

type PageSize = 10 | 20 | 50

export const DATE_RANGE_OPTIONS = [
  { value: 'today', label: 'Hari Ini' },
  { value: '7d', label: '7 Hari' },
  { value: '30d', label: '30 Hari' },
  { value: '90d', label: '90 Hari' },
] as const satisfies readonly Option<DateRangeValue>[]

export const STATUS_FILTERS = [
  { value: 'all', label: 'Semua' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
  { value: 'failed', label: 'Gagal' },
] as const satisfies readonly Option<TransactionStatusFilter>[]

export const PAGE_SIZE_OPTIONS = [10, 20, 50] as const satisfies readonly PageSize[]

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
  { value: 'amount_desc', label: 'Nominal terbesar' },
  { value: 'amount_asc', label: 'Nominal terkecil' },
] as const satisfies readonly Option<TransactionSortValue>[]
