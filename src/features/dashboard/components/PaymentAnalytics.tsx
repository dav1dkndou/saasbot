'use client'

import { CreditCard, DollarSign, PieChart, TrendingUp } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'

const DEFAULT_MONTHLY_CHANGE_TEXT = 'Data perubahan belum tersedia'
const DEFAULT_TRANSACTION_CHANGE_TEXT = 'Data perubahan belum tersedia'
const DEFAULT_BAR_GRADIENT = 'from-slate-500 to-slate-600'

const clampPercentage = (value: number) => {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.min(100, Math.max(0, value))
}

type PaymentMethodStat = {
  name: string
  percentage: number
  amount: number
  color?: string
  transactions: number
}

type RevenuePoint = {
  month: string
  revenue: number
}

interface PaymentAnalyticsProps {
  paymentMethods?: PaymentMethodStat[]
  revenueData?: RevenuePoint[]
  monthlyRevenueChangeText?: string
  transactionChangeText?: string
}

export function PaymentAnalytics({
  paymentMethods = [],
  revenueData = [],
  monthlyRevenueChangeText = DEFAULT_MONTHLY_CHANGE_TEXT,
  transactionChangeText = DEFAULT_TRANSACTION_CHANGE_TEXT,
}: PaymentAnalyticsProps) {
  const maxRevenue = Math.max(...revenueData.map(d => d.revenue), 1)
  const totalPaymentRevenue = paymentMethods.reduce((acc, method) => acc + method.amount, 0)
  const totalTransactions = paymentMethods.reduce((acc, method) => acc + method.transactions, 0)
  const totalRevenueTrend = revenueData.reduce((acc, data) => acc + data.revenue, 0)
  const avgMonthlyRevenue = revenueData.length > 0 ? totalRevenueTrend / revenueData.length : 0

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-purple-500 to-purple-600 shadow-lg">
            <PieChart className="w-6 h-6 text-white" />
          </div>
          <div>
            <h3 className="text-xl font-semibold text-white">Payment Methods</h3>
            <p className="text-white/70 text-sm">Distribusi metode pembayaran</p>
          </div>
        </div>

        <div className="space-y-4">
          {paymentMethods.length === 0 && (
            <div className="text-white/70 text-sm bg-slate-700/30 rounded-xl p-4 border border-slate-600/50">
              Belum ada data metode pembayaran.
            </div>
          )}

          {paymentMethods.map((method, index) => {
            const percentage = clampPercentage(method.percentage)
            const gradient = method.color || DEFAULT_BAR_GRADIENT

            return (
              <div key={`${method.name}-${index}`} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-4 h-4 rounded-full bg-gradient-to-r ${gradient}`} />
                    <span className="text-white font-medium">{method.name}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-white font-semibold">{percentage}%</div>
                    <div className="text-white/50 text-xs">{method.transactions} transaksi</div>
                  </div>
                </div>
                <div className="w-full bg-slate-700/50 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full bg-gradient-to-r ${gradient} transition-all duration-700`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
                <div className="text-white/70 text-sm">{formatCurrency(method.amount)}</div>
              </div>
            )
          })}
        </div>

        <div className="mt-6 pt-4 border-t border-slate-700/50">
          <div className="flex items-center justify-between">
            <span className="text-white/70">Total Revenue</span>
            <span className="text-white font-bold text-lg">{formatCurrency(totalPaymentRevenue)}</span>
          </div>
        </div>
      </div>

      <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-green-500 to-green-600 shadow-lg">
            <TrendingUp className="w-6 h-6 text-white" />
          </div>
          <div>
            <h3 className="text-xl font-semibold text-white">Revenue Trend</h3>
            <p className="text-white/70 text-sm">Pertumbuhan pendapatan 6 bulan</p>
          </div>
        </div>

        <div className="relative h-48 mb-6">
          {revenueData.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-white/70 text-sm bg-slate-700/30 rounded-xl border border-slate-600/50">
              Belum ada data revenue trend.
            </div>
          )}

          <div className="absolute inset-0 flex items-end justify-between gap-2">
            {revenueData.map((data, index) => {
              const height = (data.revenue / maxRevenue) * 100
              return (
                <div key={index} className="flex-1 flex flex-col items-center gap-2">
                  <div
                    className="w-full bg-gradient-to-t from-green-600 via-green-500 to-green-400 rounded-t-lg relative group cursor-pointer hover:shadow-lg hover:shadow-green-500/25 transition-all duration-700"
                    style={{ height: `${height}%` }}
                  >
                    <div className="absolute -top-16 left-1/2 transform -translate-x-1/2 bg-black/40 backdrop-blur-sm border border-white/20 rounded-xl p-3 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                      <div className="text-white text-xs font-semibold">
                        {data.month} 2024
                      </div>
                      <div className="text-green-300 text-xs">
                        {formatCurrency(data.revenue)}
                      </div>
                    </div>
                  </div>
                  <div className="text-white/70 text-xs font-medium">{data.month}</div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-slate-700/30 rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <DollarSign className="w-4 h-4 text-green-400" />
              <span className="text-white/70 text-sm">Avg Monthly</span>
            </div>
            <div className="text-white font-bold text-lg">{formatCurrency(avgMonthlyRevenue)}</div>
            <div className="text-green-400 text-xs">{monthlyRevenueChangeText}</div>
          </div>
          <div className="bg-slate-700/30 rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <CreditCard className="w-4 h-4 text-blue-400" />
              <span className="text-white/70 text-sm">Total Transactions</span>
            </div>
            <div className="text-white font-bold text-lg">{totalTransactions.toLocaleString('id-ID')}</div>
            <div className="text-blue-400 text-xs">{transactionChangeText}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
