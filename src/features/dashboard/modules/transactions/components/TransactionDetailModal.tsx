import { type ReactNode } from 'react'
import { Copy, CreditCard, FileText, MessageSquare, Package, User, X } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { getStatusMeta } from '../status'
import type { Transaction } from '../types'

interface TransactionDetailModalProps {
  isOpen: boolean
  transaction: Transaction | null
  processingAction: string | null
  isGeneratingInvoice: boolean
  onClose: () => void
  onCopyId: (transactionId: string) => void
  onDownloadInvoice: (transaction: Transaction) => void
}

interface DetailRowProps {
  label: string
  value: ReactNode
}

const FALLBACK_TEXT = '-'
const ITEM_VARIANT_REGEX = /- ([^,\n]+)/

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

const formatDateTime = (dateString?: string): string => {
  if (!dateString) {
    return FALLBACK_TEXT
  }

  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) {
    return FALLBACK_TEXT
  }

  return DATE_TIME_FORMATTER.format(date)
}

const extractNotesVariant = (notes?: string): string => {
  const value = notes?.match(ITEM_VARIANT_REGEX)?.[1]?.trim()
  return value || ''
}

const getOrderItemLabel = (
  item: NonNullable<Transaction['order_items']>[number],
  notesVariant: string,
): string => {
  const variantName = item.variant_name?.trim()
  const productVariantName = item.product_variants?.name?.trim()
  return variantName || productVariantName || notesVariant || 'Tanpa varian'
}

function DetailRow({ label, value }: DetailRowProps) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-white/70">{label}</span>
      <span className="text-white text-right">{value}</span>
    </div>
  )
}

export function TransactionDetailModal({
  isOpen,
  transaction,
  processingAction,
  isGeneratingInvoice,
  onClose,
  onCopyId,
  onDownloadInvoice,
}: TransactionDetailModalProps) {
  if (!isOpen || !transaction) {
    return null
  }

  const status = getStatusMeta(transaction.status)
  const isInvoiceProcessing = processingAction === `invoice-${transaction.id}` || isGeneratingInvoice
  const notesVariant = extractNotesVariant(transaction.notes)
  const orderItems = transaction.order_items ?? []

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-600 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-slate-600">
          <div>
            <h2 className="text-xl font-bold text-white">Detail Transaksi</h2>
            <p className="text-white/60 text-sm mt-1">ID Transaksi: {transaction.id.slice(0, 8)}...</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors"
            title="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto max-h-[calc(90vh-120px)]">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <div className="bg-slate-700/50 rounded-xl p-4">
                <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
                  <CreditCard className="w-5 h-5" />
                  Informasi Transaksi
                </h3>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-white/70">Status:</span>
                    <span className={`px-3 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 ${status.colorClass}`}>
                      {status.icon}
                      {status.label}
                    </span>
                  </div>
                  <DetailRow label="Total Nominal:" value={<span className="font-semibold">{formatCurrency(transaction.total_amount)}</span>} />
                  <DetailRow label="Metode Pembayaran:" value={transaction.payment_method || FALLBACK_TEXT} />
                  <DetailRow label="Dibuat:" value={formatDateTime(transaction.created_at)} />
                  {transaction.updated_at && (
                    <DetailRow label="Diperbarui:" value={formatDateTime(transaction.updated_at)} />
                  )}
                </div>
              </div>

              <div className="bg-slate-700/50 rounded-xl p-4">
                <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
                  <User className="w-5 h-5" />
                  Informasi Customer
                </h3>
                <div className="space-y-3">
                  <DetailRow label="Nama:" value={transaction.customer_name || FALLBACK_TEXT} />
                  {transaction.customer_telegram && (
                    <DetailRow label="Telegram:" value={transaction.customer_telegram} />
                  )}
                  <DetailRow
                    label="User ID:"
                    value={<span className="font-mono text-sm">{String(transaction.telegram_user_id).slice(-8)}</span>}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-slate-700/50 rounded-xl p-4">
                <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
                  <Package className="w-5 h-5" />
                  Item Pesanan
                </h3>
                <div className="space-y-3">
                  {orderItems.length === 0 ? (
                    <div className="text-center py-4 text-white/50">Tidak ada item pesanan</div>
                  ) : (
                    orderItems.map((item, index) => (
                      <div
                        key={`${item.product_name}-${item.variant_name || item.product_variants?.id || index}`}
                        className="text-white/70 text-sm"
                      >
                        {getOrderItemLabel(item, notesVariant)}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {transaction.notes && (
                <div className="bg-slate-700/50 rounded-xl p-4">
                  <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
                    <MessageSquare className="w-5 h-5" />
                    Catatan
                  </h3>
                  <p className="text-white/80">{transaction.notes}</p>
                </div>
              )}

              {transaction.store_name && (
                <div className="bg-slate-700/50 rounded-xl p-4">
                  <h3 className="text-white font-semibold mb-3">Informasi Toko</h3>
                  <div className="space-y-2">
                    <DetailRow label="Toko:" value={transaction.store_name} />
                    <DetailRow label="Bot:" value={transaction.bot_name || FALLBACK_TEXT} />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 mt-6 pt-6 border-t border-slate-600">
            <button
              type="button"
              onClick={() => onCopyId(transaction.id)}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors flex items-center gap-2"
            >
              <Copy className="w-4 h-4" />
              Salin ID
            </button>
            <button
              type="button"
              onClick={() => onDownloadInvoice(transaction)}
              disabled={isInvoiceProcessing}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              Unduh Invoice
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-600 hover:bg-slate-500 text-white rounded-lg transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
