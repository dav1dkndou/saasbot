import { Search } from 'lucide-react'
import { DATE_RANGE_OPTIONS, SORT_OPTIONS, STATUS_FILTERS } from '../constants'
import type { DateRangeValue, TransactionSortValue, TransactionStatusFilter } from '../types'

interface FilterOption<TValue extends string> {
  value: TValue
  label: string
}

interface TransactionsFiltersProps {
  searchTerm: string
  onSearchTermChange: (value: string) => void
  dateRange: DateRangeValue
  onDateRangeChange: (value: DateRangeValue) => void
  sortBy: TransactionSortValue
  onSortByChange: (value: TransactionSortValue) => void
  filterStatus: TransactionStatusFilter
  onStatusChange: (value: TransactionStatusFilter) => void
  statusCounts: Record<TransactionStatusFilter, number>
}

const STATUS_BUTTON_ACTIVE_CLASS = 'bg-blue-500/30 text-blue-400 border-2 border-blue-500/50'
const STATUS_BUTTON_IDLE_CLASS = 'bg-slate-800/50 text-white/70 border border-slate-600/50 hover:bg-slate-800/80 hover:text-white'
const STATUS_COUNT_ACTIVE_CLASS = 'bg-blue-500/50 text-blue-200'
const STATUS_COUNT_IDLE_CLASS = 'bg-slate-700/50 text-white/50'
const BASE_SELECT_CLASS = 'bg-slate-800/50 border border-slate-600/50 text-white rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent'

const createValueGuard = <TValue extends string>(options: readonly FilterOption<TValue>[]) => {
  const allowedValues = new Set(options.map((option) => option.value))
  return (value: string): value is TValue => allowedValues.has(value as TValue)
}

const isDateRangeValue = createValueGuard<DateRangeValue>(DATE_RANGE_OPTIONS)

const isTransactionSortValue = createValueGuard<TransactionSortValue>(SORT_OPTIONS)

const getStatusButtonClassName = (isActive: boolean) =>
  `px-4 py-2.5 rounded-xl font-medium text-sm whitespace-nowrap transition-all duration-300 flex items-center gap-2 ${isActive ? STATUS_BUTTON_ACTIVE_CLASS : STATUS_BUTTON_IDLE_CLASS
  }`

const getStatusCountClassName = (isActive: boolean) =>
  `px-2 py-0.5 rounded-full text-xs font-bold ${isActive ? STATUS_COUNT_ACTIVE_CLASS : STATUS_COUNT_IDLE_CLASS}`

function FilterSelect<TValue extends string>({
  value,
  options,
  onValueChange,
  ariaLabel,
}: {
  value: TValue
  options: readonly FilterOption<TValue>[]
  onValueChange: (value: TValue) => void
  ariaLabel?: string
}) {
  return (
    <select
      value={value}
      onChange={(event) => onValueChange(event.target.value as TValue)}
      className={BASE_SELECT_CLASS}
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function TransactionsFilters({
  searchTerm,
  onSearchTermChange,
  dateRange,
  onDateRangeChange,
  sortBy,
  onSortByChange,
  filterStatus,
  onStatusChange,
  statusCounts,
}: TransactionsFiltersProps) {
  const handleDateRangeChange = (nextValue: string) => {
    if (isDateRangeValue(nextValue)) {
      onDateRangeChange(nextValue)
    }
  }

  const handleSortChange = (nextValue: string) => {
    if (isTransactionSortValue(nextValue)) {
      onSortByChange(nextValue)
    }
  }

  return (
    <>
      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
        <h3 className="text-white font-semibold mb-4">Filter Status</h3>
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {STATUS_FILTERS.map((statusOption) => (
            <button
              key={statusOption.value}
              type="button"
              onClick={() => onStatusChange(statusOption.value)}
              className={getStatusButtonClassName(filterStatus === statusOption.value)}
            >
              <span>{statusOption.label}</span>
              <span className={getStatusCountClassName(filterStatus === statusOption.value)}>
                {statusCounts[statusOption.value]}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/50 w-5 h-5" />
            <input
              type="text"
              placeholder="Cari transaksi..."
              value={searchTerm}
              onChange={(event) => onSearchTermChange(event.target.value)}
              className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-xl pl-10 pr-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <FilterSelect
            value={dateRange}
            options={DATE_RANGE_OPTIONS}
            onValueChange={handleDateRangeChange}
          />

          <FilterSelect
            value={sortBy}
            options={SORT_OPTIONS}
            onValueChange={handleSortChange}
            ariaLabel="Urutkan transaksi"
          />
        </div>
      </div>
    </>
  )
}
