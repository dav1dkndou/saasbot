import { CheckCircle, ChevronLeft, ChevronRight, CreditCard, DollarSign, ExternalLink, Eye, FileText, Loader2, MoreVertical, User, XCircle } from 'lucide-react'
import { formatCurrencyFull } from '@/lib/formatters'
import { PAGE_SIZE_OPTIONS } from '../constants'
import { getStatusMeta } from '../status'
import type { Transaction } from '../types'

interface TransactionsTableProps {
  transactions: Transaction[]
  currentPage: number
  totalPages: number
  totalFilteredTransactions: number
  itemsPerPage: number
  startIndex: number
  endIndex: number
  processingAction: string | null
  openDropdownId: string | null
  setCurrentPage: (page: number | ((prev: number) => number)) => void
  setItemsPerPage: (size: number) => void
  setOpenDropdownId: (id: string | null) => void
  onViewDetail: (transaction: Transaction) => void
  onExternalLink: (transaction: Transaction) => void
  onCancelTransaction: (transaction: Transaction) => void
  onRefundTransaction: (transaction: Transaction) => void
}

interface TableHeaderCell {
  label: string
  className?: string
}

const HEADER_CELL_CLASS_NAME = 'text-left text-white/70 font-medium px-3 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm'
const tableHeaders: TableHeaderCell[] = [
  { label: 'Transaksi' },
  { label: 'Pelanggan' },
  { label: 'Produk', className: 'hidden lg:table-cell' },
  { label: 'Nominal' },
  { label: 'Pembayaran', className: 'hidden sm:table-cell' },
  { label: 'Status' },
  { label: 'Tanggal', className: 'hidden md:table-cell' },
  { label: 'Aksi' },
]

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const timeFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
})

const getActionKey = (action: 'external' | 'cancel' | 'refund', transactionId: string) => `${action}-${transactionId}`

const getDisplayedRangeStart = (totalFilteredTransactions: number, startIndex: number) =>
  totalFilteredTransactions === 0 ? 0 : startIndex + 1

const getDisplayedRangeEnd = (endIndex: number, totalFilteredTransactions: number) =>
  Math.min(endIndex, totalFilteredTransactions)

const formatDate = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '-'
  }

  return dateFormatter.format(date)
}

const formatTime = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '-'
  }

  return timeFormatter.format(date)
}

const getCustomerSecondaryText = (transaction: Transaction) =>
  transaction.customer_telegram || `ID: ${String(transaction.telegram_user_id).slice(-8)}`

const getProductSummary = (transaction: Transaction) => {
  const orderItems = transaction.order_items || []

  if (orderItems.length === 0) {
    return {
      text: 'Produk tidak diketahui',
      moreCount: 0,
    }
  }

  return {
    text: orderItems.map((item) => item.product_name).join(', '),
    moreCount: Math.max(0, orderItems.length - 1),
  }
}

const canCancelTransaction = (transaction: Transaction) => transaction.status === 'pending'

const canRefundTransaction = (transaction: Transaction) => {
  const isCompletedOrder = transaction.raw_status === 'completed' || transaction.raw_status === 'delivered'
  const isPaidOrder = transaction.payment_status === 'paid' || transaction.payment_status === 'confirmed'
  return isCompletedOrder && isPaidOrder
}

const shouldShowNoAction = (transaction: Transaction) => {
  const isNonPendingAndNonCompleted = transaction.status !== 'pending' && transaction.status !== 'completed'
  return isNonPendingAndNonCompleted && transaction.payment_status !== 'refunded'
}

export function TransactionsTable({
  transactions,
  currentPage,
  totalPages,
  totalFilteredTransactions,
  itemsPerPage,
  startIndex,
  endIndex,
  processingAction,
  openDropdownId,
  setCurrentPage,
  setItemsPerPage,
  setOpenDropdownId,
  onViewDetail,
  onExternalLink,
  onCancelTransaction,
  onRefundTransaction,
}: TransactionsTableProps) {
  const rangeStart = getDisplayedRangeStart(totalFilteredTransactions, startIndex)
  const rangeEnd = getDisplayedRangeEnd(endIndex, totalFilteredTransactions)

  return (
    <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-2xl overflow-hidden">
      <div className="p-6 border-b border-slate-600/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <FileText className="w-5 h-5" />
              Riwayat Transaksi
            </h2>
            <p className="text-white/60 text-sm mt-1">
              Menampilkan {rangeStart}-{rangeEnd} dari {totalFilteredTransactions} transaksi
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor="itemsPerPage" className="text-sm text-white/70 whitespace-nowrap">
              Tampilkan:
            </label>
            <select
              id="itemsPerPage"
              value={itemsPerPage}
              onChange={(event) => {
                setItemsPerPage(Number(event.target.value))
                setCurrentPage(1)
              }}
              className="bg-slate-800 border border-slate-600 text-white rounded-lg px-3 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <span className="text-sm text-white/70">per halaman</span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
        <table className="w-full min-w-[800px]">
          <thead className="bg-slate-800/50">
            <tr>
              {tableHeaders.map((header) => (
                <th key={header.label} className={`${HEADER_CELL_CLASS_NAME} ${header.className || ''}`.trim()}>
                  {header.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {transactions.length > 0 ? (
              transactions.map((transaction) => {
                const status = getStatusMeta(transaction.status)
                const productSummary = getProductSummary(transaction)
                const externalActionKey = getActionKey('external', transaction.id)
                const cancelActionKey = getActionKey('cancel', transaction.id)
                const refundActionKey = getActionKey('refund', transaction.id)

                return (
                  <tr key={transaction.id} className="border-b border-slate-600/30 hover:bg-slate-800/30 transition-all duration-300">
                    <td className="px-3 sm:px-6 py-3 sm:py-4">
                      <div>
                        <div className="text-white font-medium text-sm">{transaction.id.slice(0, 8)}...</div>
                        <div className="text-white/60 text-xs sm:text-sm">Order: {transaction.order_id.slice(0, 8)}...</div>
                        <div className="text-white/50 text-xs hidden sm:block">{transaction.bot_name}</div>
                      </div>
                    </td>
                    <td className="px-3 sm:px-6 py-3 sm:py-4">
                      <div className="flex items-center gap-2 sm:gap-3">
                        <div className="w-6 h-6 sm:w-8 sm:h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                          <User className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-white font-medium text-sm truncate">{transaction.customer_name}</div>
                          <div className="text-white/60 text-xs truncate">{getCustomerSecondaryText(transaction)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 sm:px-6 py-3 sm:py-4 hidden lg:table-cell">
                      <div className="text-white text-sm">{productSummary.text}</div>
                      {productSummary.moreCount > 0 && (
                        <div className="text-white/60 text-xs">+{productSummary.moreCount} item lainnya</div>
                      )}
                    </td>
                    <td className="px-3 sm:px-6 py-3 sm:py-4">
                      <div className="font-bold text-green-400 text-sm sm:text-base">{formatCurrencyFull(transaction.total_amount)}</div>
                    </td>
                    <td className="px-3 sm:px-6 py-3 sm:py-4 hidden sm:table-cell">
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-white/60" />
                        <span className="text-white text-sm">{transaction.payment_method || '-'}</span>
                      </div>
                    </td>
                    <td className="px-3 sm:px-6 py-3 sm:py-4">
                      <span className={`px-2 sm:px-3 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 w-fit ${status.colorClass}`}>
                        {status.icon}
                        <span className="hidden sm:inline">{status.label}</span>
                      </span>
                    </td>
                    <td className="px-3 sm:px-6 py-3 sm:py-4 hidden md:table-cell">
                      <div className="text-white text-sm">{formatDate(transaction.created_at)}</div>
                      <div className="text-white/60 text-xs">{formatTime(transaction.created_at)}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewDetail(transaction)}
                          className="p-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg transition-all duration-300"
                          title="Lihat detail transaksi"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onExternalLink(transaction)}
                          disabled={processingAction === externalActionKey}
                          className="p-2 bg-gray-500/20 hover:bg-gray-500/30 text-gray-400 rounded-lg transition-all duration-300 disabled:opacity-50"
                          title="Buka link eksternal"
                        >
                          {processingAction === externalActionKey ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ExternalLink className="w-4 h-4" />
                          )}
                        </button>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenDropdownId(openDropdownId === transaction.id ? null : transaction.id)
                            }}
                            className="p-2 bg-gray-500/20 hover:bg-gray-500/30 text-gray-400 rounded-lg transition-all duration-300"
                            title="Menu aksi lainnya"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openDropdownId === transaction.id && (
                            <div className="absolute right-0 top-full mt-2 w-56 bg-slate-800 border border-slate-600 rounded-lg shadow-xl z-50">
                              <div className="py-2">
                                {canCancelTransaction(transaction) && (
                                  <button
                                    type="button"
                                    onClick={() => onCancelTransaction(transaction)}
                                    disabled={processingAction === cancelActionKey}
                                    className="w-full px-4 py-2 text-left text-red-400 hover:bg-slate-700 flex items-center gap-3 disabled:opacity-50"
                                  >
                                    {processingAction === cancelActionKey ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <XCircle className="w-4 h-4" />
                                    )}
                                    Batalkan Transaksi
                                  </button>
                                )}

                                {canRefundTransaction(transaction) && (
                                  <button
                                    type="button"
                                    onClick={() => onRefundTransaction(transaction)}
                                    disabled={processingAction === refundActionKey}
                                    className="w-full px-4 py-2 text-left text-yellow-400 hover:bg-slate-700 flex items-center gap-3 disabled:opacity-50"
                                  >
                                    {processingAction === refundActionKey ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <DollarSign className="w-4 h-4" />
                                    )}
                                    Refund ke Saldo
                                  </button>
                                )}

                                {shouldShowNoAction(transaction) && (
                                  <div className="px-4 py-3 text-sm text-white/50 text-center">Tidak ada aksi tersedia</div>
                                )}

                                {transaction.payment_status === 'refunded' && (
                                  <div className="px-4 py-3 text-sm text-green-400 text-center flex items-center gap-2 justify-center">
                                    <CheckCircle className="w-4 h-4" />
                                    Sudah direfund
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={8} className="text-center py-12">
                  <CreditCard className="w-16 h-16 text-white/30 mx-auto mb-4" />
                  <h3 className="text-white/70 text-lg font-medium mb-2">Tidak ada transaksi ditemukan</h3>
                  <p className="text-white/50">Coba ubah filter atau kata kunci pencarian</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalFilteredTransactions > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 border-t border-slate-600/50">
          <div className="text-sm text-white/70 text-center sm:text-left">
            Menampilkan {rangeStart}-{rangeEnd} dari {totalFilteredTransactions} transaksi
          </div>

          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-white"
              title="Halaman sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="text-sm text-white/70 px-2">{currentPage} / {totalPages}</div>

            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              disabled={currentPage === totalPages}
              className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-white"
              title="Halaman berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
