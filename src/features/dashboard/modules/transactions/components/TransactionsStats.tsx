import type { ReactNode } from 'react'
import { ArrowUpRight, CheckCircle, Clock, CreditCard, DollarSign, TrendingUp, XCircle, type LucideIcon } from 'lucide-react'
import { formatCurrency, formatCurrencyFull } from '@/lib/formatters'

interface TransactionsStatsProps {
  totalRevenue: number
  successRate: string
  withdrawableAmount: number
  processingAmount: number
  pendingTransactions: number
  completedTransactions: number
  failedAndCancelledTransactions: number
  averageOrderValue: number
  onWithdrawClick: () => void
}

interface StatCardProps {
  icon: LucideIcon
  iconColorClass: string
  iconBackgroundClass: string
  title: string
  subtitle: string
  value: ReactNode
  footer?: ReactNode
  action?: ReactNode
  className?: string
}

const CARD_CLASS_NAME = 'bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6'
const ICON_WRAPPER_CLASS_NAME = 'p-2 sm:p-3 rounded-lg sm:rounded-xl'
const HEADER_TITLE_CLASS_NAME = 'text-white font-semibold text-xs sm:text-sm lg:text-base truncate'
const HEADER_SUBTITLE_CLASS_NAME = 'text-white/60 text-[10px] sm:text-xs lg:text-sm truncate'
const VALUE_CLASS_NAME = 'text-lg sm:text-2xl lg:text-3xl font-bold text-white truncate'
const FOOTER_CLASS_NAME = 'text-[10px] sm:text-xs lg:text-sm font-medium truncate'

function StatCard({
  icon: Icon,
  iconColorClass,
  iconBackgroundClass,
  title,
  subtitle,
  value,
  footer,
  action,
  className,
}: StatCardProps) {
  return (
    <div className={`${CARD_CLASS_NAME}${className ? ` ${className}` : ''}`}>
      <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
        <div className={`${ICON_WRAPPER_CLASS_NAME} ${iconBackgroundClass}`}>
          <Icon className={`w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 ${iconColorClass}`} />
        </div>
        <div className="min-w-0">
          <h3 className={HEADER_TITLE_CLASS_NAME}>{title}</h3>
          <p className={HEADER_SUBTITLE_CLASS_NAME}>{subtitle}</p>
        </div>
      </div>

      <div className={`${VALUE_CLASS_NAME} mb-1 sm:mb-2`}>{value}</div>
      {footer ? <div className={FOOTER_CLASS_NAME}>{footer}</div> : null}
      {action}
    </div>
  )
}

export function TransactionsStats({
  totalRevenue,
  successRate,
  withdrawableAmount,
  processingAmount,
  pendingTransactions,
  completedTransactions,
  failedAndCancelledTransactions,
  averageOrderValue,
  onWithdrawClick,
}: TransactionsStatsProps) {
  const topCards: StatCardProps[] = [
    {
      icon: DollarSign,
      iconColorClass: 'text-green-400',
      iconBackgroundClass: 'bg-green-500/20 border border-green-500/30',
      title: 'Total Revenue',
      subtitle: 'Total penjualan',
      value: formatCurrencyFull(totalRevenue),
      footer: (
        <div className="flex items-center gap-1 text-green-400">
          <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4" />
          <span className="truncate">+{successRate}% bulan ini</span>
        </div>
      ),
    },
    {
      icon: ArrowUpRight,
      iconColorClass: 'text-blue-400',
      iconBackgroundClass: 'bg-blue-500/20 border border-blue-500/30',
      title: 'Bisa Ditarik',
      subtitle: 'Revenue tersedia',
      value: formatCurrencyFull(withdrawableAmount),
      action: (
        <button
          type="button"
          onClick={onWithdrawClick}
          className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-2 sm:px-3 lg:px-4 py-1 sm:py-1.5 lg:py-2 rounded-lg sm:rounded-xl font-medium text-[10px] sm:text-xs lg:text-sm transition-all duration-300 inline-flex items-center gap-1 sm:gap-2"
        >
          <ArrowUpRight className="w-3 h-3 sm:w-4 sm:h-4" />
          <span className="hidden sm:inline">Tarik Revenue</span>
          <span className="sm:hidden">Tarik</span>
        </button>
      ),
    },
    {
      icon: Clock,
      iconColorClass: 'text-yellow-400',
      iconBackgroundClass: 'bg-yellow-500/20 border border-yellow-500/30',
      title: 'Sedang Diproses',
      subtitle: 'Transaksi pending',
      value: formatCurrency(processingAmount),
      footer: <span className="text-yellow-400">{pendingTransactions} transaksi menunggu pembayaran</span>,
      className: 'col-span-2 lg:col-span-1',
    },
  ]

  const bottomCards: StatCardProps[] = [
    {
      icon: CheckCircle,
      iconColorClass: 'text-green-400',
      iconBackgroundClass: 'bg-green-500/20 border border-green-500/30',
      title: 'Selesai',
      subtitle: 'Transaksi selesai',
      value: completedTransactions,
      footer: <span className="text-green-400">Tingkat sukses: {successRate}%</span>,
    },
    {
      icon: Clock,
      iconColorClass: 'text-yellow-400',
      iconBackgroundClass: 'bg-yellow-500/20 border border-yellow-500/30',
      title: 'Pending',
      subtitle: 'Menunggu bayar',
      value: pendingTransactions,
      footer: <span className="text-yellow-400">{formatCurrency(processingAmount)}</span>,
    },
    {
      icon: XCircle,
      iconColorClass: 'text-red-400',
      iconBackgroundClass: 'bg-red-500/20 border border-red-500/30',
      title: 'Gagal + Batal',
      subtitle: 'Transaksi gagal',
      value: failedAndCancelledTransactions,
      footer: <span className="text-red-400">Gagal + Dibatalkan</span>,
    },
    {
      icon: CreditCard,
      iconColorClass: 'text-blue-400',
      iconBackgroundClass: 'bg-blue-500/20 border border-blue-500/30',
      title: 'Avg Order',
      subtitle: 'Rata-rata nilai',
      value: formatCurrency(averageOrderValue),
      footer: <span className="text-blue-400">Per transaksi</span>,
    },
  ]

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-6">
        {topCards.map((card) => (
          <StatCard key={card.title} {...card} />
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
        {bottomCards.map((card) => (
          <StatCard key={card.title} {...card} />
        ))}
      </div>
    </>
  )
}
