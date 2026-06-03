'use client'

import { useRouter } from 'next/navigation'
import type { ComponentType } from 'react'
import {
  Plus,
  ShoppingBag,
  Bot,
  BarChart3,
  Users,
  CreditCard,
  Zap,
} from 'lucide-react'

interface QuickAction {
  title: string
  description: string
  icon: ComponentType<{ className?: string }>
  href: string
  gradient: string
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    title: 'Tambah Produk',
    description: 'Buat produk digital baru',
    icon: Plus,
    href: '/dashboard/products',
    gradient: 'from-blue-500 to-blue-600',
  },
  {
    title: 'Kelola Pesanan',
    description: 'Lihat dan proses pesanan',
    icon: ShoppingBag,
    href: '/dashboard/transactions',
    gradient: 'from-green-500 to-green-600',
  },
  {
    title: 'Kelola Bot',
    description: 'Setup dan kelola Telegram bot',
    icon: Bot,
    href: '/dashboard/bots',
    gradient: 'from-purple-500 to-purple-600',
  },
  {
    title: 'Analytics',
    description: 'Lihat statistik dan laporan',
    icon: BarChart3,
    href: '/dashboard/analytics',
    gradient: 'from-orange-500 to-orange-600',
  },
  {
    title: 'Customers',
    description: 'Kelola data pelanggan',
    icon: Users,
    href: '/dashboard/customers',
    gradient: 'from-pink-500 to-pink-600',
  },
  {
    title: 'Subscription',
    description: 'Upgrade atau kelola plan',
    icon: CreditCard,
    href: '/dashboard/subscription/history',
    gradient: 'from-cyan-500 to-cyan-600',
  },
]

export function QuickActions() {
  const router = useRouter()

  return (
    <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl lg:rounded-3xl p-4 sm:p-5 lg:p-6">
      <div className="flex items-center gap-2 mb-3 sm:mb-4">
        <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-400" />
        <h3 className="text-base sm:text-lg font-semibold text-white">Aksi Cepat</h3>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon

          return (
            <button
              key={action.title}
              type="button"
              onClick={() => router.push(action.href)}
              className="flex flex-col items-center gap-1.5 sm:gap-2 p-2.5 sm:p-3 lg:p-4 bg-slate-700/30 border border-slate-600/30 rounded-xl sm:rounded-2xl hover:bg-slate-600/30 hover:scale-[1.03] active:scale-95 transition-all duration-200 group"
            >
              <div className={`p-2 sm:p-2.5 lg:p-3 rounded-lg sm:rounded-xl bg-gradient-to-br ${action.gradient} shadow-lg group-hover:shadow-xl transition-shadow`}>
                <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="text-center">
                <p className="text-white font-medium text-[11px] sm:text-xs lg:text-sm leading-tight">{action.title}</p>
                <p className="text-white/50 text-[10px] sm:text-xs mt-0.5 hidden lg:block">{action.description}</p>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
