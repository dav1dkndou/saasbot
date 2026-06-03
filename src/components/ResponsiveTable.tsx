'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

type TableRow = Record<string, unknown>

const compareValues = (left: unknown, right: unknown): number => {
  if (left === right) return 0

  if (typeof left === 'number' && typeof right === 'number') {
    return left < right ? -1 : 1
  }

  const leftValue = String(left ?? '')
  const rightValue = String(right ?? '')
  return leftValue < rightValue ? -1 : 1
}

interface Column {
  key: string
  label: string
  sortable?: boolean
  className?: string
  render?(value: unknown, row: TableRow): React.ReactNode
  mobileHidden?: boolean
  tabletHidden?: boolean
}

interface ResponsiveTableProps {
  columns: Column[]
  data: TableRow[]
  loading?: boolean
  emptyMessage?: string
  onRowClick?: (row: TableRow) => void
  rowActions?: (row: TableRow) => React.ReactNode
  className?: string
  mobileCardView?: boolean
}

export function ResponsiveTable({
  columns,
  data,
  loading = false,
  emptyMessage = 'No data available',
  onRowClick,
  rowActions,
  className = '',
  mobileCardView = true
}: ResponsiveTableProps) {
  const [sortColumn, setSortColumn] = useState<string | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  const mobileVisibleColumns = useMemo(
    () => columns.filter((col) => !col.mobileHidden),
    [columns]
  )

  const sortedData = useMemo(() => {
    if (!sortColumn) {
      return data
    }

    const cloned = [...data]
    cloned.sort((a, b) => {
      const aValue = a[sortColumn]
      const bValue = b[sortColumn]

      const comparison = compareValues(aValue, bValue)
      return sortDirection === 'asc' ? comparison : -comparison
    })

    return cloned
  }, [data, sortColumn, sortDirection])

  const handleSort = (columnKey: string) => {
    const column = columns.find(col => col.key === columnKey)
    if (!column?.sortable) return

    if (sortColumn === columnKey) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortColumn(columnKey)
      setSortDirection('asc')
    }
  }

  const getRowKey = (row: TableRow, index: number) => {
    const id = row.id
    if (typeof id === 'string' || typeof id === 'number') {
      return id
    }

    return index
  }

  const renderCellValue = (column: Column, row: TableRow): React.ReactNode => {
    const value = row[column.key]
    if (column.render) {
      return column.render(value, row)
    }

    if (value === null || value === undefined) {
      return ''
    }

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return value
    }

    return String(value)
  }

  if (loading) {
    return (
      <div className={`bg-slate-800/50 rounded-xl overflow-hidden ${className}`}>
        <div className="p-8 text-center">
          <div className="animate-spin w-8 h-8 border-2 border-blue-400 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-white/60">Loading data...</p>
        </div>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className={`bg-slate-800/50 rounded-xl overflow-hidden ${className}`}>
        <div className="p-8 text-center">
          <p className="text-white/60">{emptyMessage}</p>
        </div>
      </div>
    )
  }

  return (
    <div className={`bg-slate-800/50 rounded-xl overflow-hidden ${className}`}>
      <div className={`${mobileCardView ? 'hidden lg:block' : ''} overflow-x-auto`}>
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-600/50">
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={`
                    text-left p-4 text-white/80 font-medium text-sm
                    ${column.sortable ? 'cursor-pointer hover:text-white' : ''}
                    ${column.className || ''}
                    ${column.mobileHidden ? 'hidden sm:table-cell' : ''}
                    ${column.tabletHidden ? 'hidden lg:table-cell' : ''}
                  `}
                  onClick={() => column.sortable && handleSort(column.key)}
                >
                  <div className="flex items-center gap-2">
                    {column.label}
                    {column.sortable && (
                      <div className="flex flex-col">
                        <ChevronUp
                          className={`w-3 h-3 ${sortColumn === column.key && sortDirection === 'asc'
                              ? 'text-blue-400'
                              : 'text-white/30'
                            }`}
                        />
                        <ChevronDown
                          className={`w-3 h-3 -mt-1 ${sortColumn === column.key && sortDirection === 'desc'
                              ? 'text-blue-400'
                              : 'text-white/30'
                            }`}
                        />
                      </div>
                    )}
                  </div>
                </th>
              ))}
              {rowActions && (
                <th className="text-left p-4 text-white/80 font-medium text-sm w-12">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {sortedData.map((row, index) => (
              <tr
                key={getRowKey(row, index)}
                className={`
                  border-b border-slate-600/30 hover:bg-slate-700/30 transition-colors
                  ${onRowClick ? 'cursor-pointer' : ''}
                `}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`
                      p-4 text-white/70 text-sm
                      ${column.className || ''}
                      ${column.mobileHidden ? 'hidden sm:table-cell' : ''}
                      ${column.tabletHidden ? 'hidden lg:table-cell' : ''}
                    `}
                  >
                    {renderCellValue(column, row)}
                  </td>
                ))}
                {rowActions && (
                  <td className="p-4 text-white/70 text-sm">
                    <div className="flex items-center justify-center">
                      {rowActions(row)}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mobileCardView && (
        <div className="lg:hidden space-y-4 p-4">
          {sortedData.map((row, index) => (
            <div
              key={getRowKey(row, index)}
              className={`
                bg-slate-700/50 rounded-lg p-4 border border-slate-600/30
                ${onRowClick ? 'cursor-pointer hover:bg-slate-700/70' : ''}
                transition-colors
              `}
              onClick={() => onRowClick?.(row)}
            >
              {mobileVisibleColumns.map((column) => (
                  <div key={column.key} className="flex justify-between items-start mb-2 last:mb-0">
                    <span className="text-white/60 text-sm font-medium min-w-0 flex-1">
                      {column.label}:
                    </span>
                    <span className="text-white/80 text-sm ml-2 text-right">
                      {renderCellValue(column, row)}
                    </span>
                  </div>
                ))}

              {rowActions && (
                <div className="flex justify-end mt-3 pt-3 border-t border-slate-600/30">
                  {rowActions(row)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface StatCard {
  title: string
  value: string | number
  icon: React.ReactNode
  color?: string
  change?: {
    value: string
    type: 'increase' | 'decrease' | 'neutral'
  }
}

interface ResponsiveStatsProps {
  stats: StatCard[]
  className?: string
}

export function ResponsiveStats({ stats, className = '' }: ResponsiveStatsProps) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 ${className}`}>
      {stats.map((stat, index) => (
        <div
          key={index}
          className="bg-slate-800/50 rounded-xl p-4 sm:p-6 border border-slate-600/30"
        >
          <div className="flex items-center justify-between mb-3">
            <div className={`p-2 sm:p-3 rounded-lg ${stat.color || 'bg-blue-500/20'}`}>
              {stat.icon}
            </div>
            {stat.change && (
              <div className={`text-xs sm:text-sm font-medium ${stat.change.type === 'increase' ? 'text-green-400' :
                  stat.change.type === 'decrease' ? 'text-red-400' :
                    'text-white/60'
                }`}>
                {stat.change.value}
              </div>
            )}
          </div>
          <div>
            <p className="text-white/60 text-xs sm:text-sm mb-1">{stat.title}</p>
            <p className="text-white font-bold text-lg sm:text-xl lg:text-2xl">
              {typeof stat.value === 'number' ? stat.value.toLocaleString('id-ID') : stat.value}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}
