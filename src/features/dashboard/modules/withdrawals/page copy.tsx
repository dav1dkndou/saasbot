'use client'

import { useState } from 'react'
import { formatCurrency } from '@/lib/formatters'
import { HelpCircle, FileText, Clock, Info, MessageCircle } from 'lucide-react'
import { ResponsiveModal } from '@/components/ResponsiveModal'
import { ResponsiveDashboardLayout } from '@/components/ResponsiveDashboardLayout'
import {
  WITHDRAWAL_LIMITS,
  WITHDRAWAL_PROCESS_STEPS,
  WITHDRAWAL_REQUIREMENTS,
  WITHDRAWAL_SUPPORT_MESSAGE,
  WITHDRAWAL_TUTORIAL_STEPS,
} from '@/features/withdrawals/constants'

import { BalanceWithdraw } from '../../components/BalanceWithdraw'

export default function WithdrawalsPage() {
  const [showTutorialModal, setShowTutorialModal] = useState(false)
  return (
    <ResponsiveDashboardLayout
      title="Withdraw Saldo"
      description="Kelola penarikan saldo revenue Anda"
      actions={
        <button
          type="button"
          onClick={() => setShowTutorialModal(true)}
          className="bg-slate-700/60 hover:bg-slate-700/80 text-white/90 border border-slate-600/50 px-3 sm:px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-all duration-300 text-sm touch-target"
          aria-label="Buka panduan withdraw"
        >
          <HelpCircle className="w-4 h-4" />
          <span className="hidden sm:inline">Tutorial</span>
          <span className="sm:hidden">Bantuan</span>
        </button>
      }
    >

      <ResponsiveModal
        isOpen={showTutorialModal}
        onClose={() => setShowTutorialModal(false)}
        title="Panduan Withdraw"
        size="lg"
        contentClassName="space-y-4"
      >
        <div className="space-y-3 text-sm text-white/80">
          <p>Ikuti langkah-langkah berikut untuk melakukan withdraw saldo dengan aman:</p>
          <ol className="list-decimal list-inside space-y-2">
            {WITHDRAWAL_TUTORIAL_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3">
            <p className="text-blue-300">Tips: Hindari kesalahan nomor rekening agar proses lebih cepat.</p>
          </div>
        </div>
      </ResponsiveModal>

      {/* Withdraw Component */}
      <BalanceWithdraw />

      {/* Info Section */}
      <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-3 sm:mb-4">
          <Info className="w-5 h-5 text-blue-400" />
          <h2 className="text-base sm:text-lg font-semibold text-white">Informasi Withdraw</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <FileText className="w-4 h-4 text-green-400" />
              <h3 className="text-white font-medium">Syarat & Ketentuan</h3>
            </div>
            <ul className="space-y-2 text-white/70 text-sm">
              <li className="flex items-start gap-2">
                <span className="text-green-400 mt-1">•</span>
                <span>Minimum withdraw: <strong className="text-white">{formatCurrency(WITHDRAWAL_LIMITS.minAmount)}</strong></span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-400 mt-1">•</span>
                <span>Maksimum withdraw: <strong className="text-white">{formatCurrency(WITHDRAWAL_LIMITS.maxAmount)}</strong></span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-400 mt-1">•</span>
                <span>Biaya admin: <strong className="text-white">{formatCurrency(WITHDRAWAL_LIMITS.adminFee)}</strong> (semua nominal)</span>
              </li>
              {WITHDRAWAL_REQUIREMENTS.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="text-green-400 mt-1">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-3">
              <Clock className="w-4 h-4 text-amber-400" />
              <h3 className="text-white font-medium">Proses Withdraw</h3>
            </div>
            <div className="space-y-3">
              {WITHDRAWAL_PROCESS_STEPS.map((step) => (
                <div key={step.step} className="flex items-start gap-3">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center mt-0.5 ${step.badgeClass}`}>
                    <span className={`text-xs font-bold ${step.textClass}`}>{step.step}</span>
                  </div>
                  <div>
                    <div className="text-white/80 font-medium">{step.title}</div>
                    <div className="text-white/60 text-sm">{step.description}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Support Info */}
        <div className="mt-6 pt-6 border-t border-slate-700/50">
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-blue-500/20 rounded-lg">
                <MessageCircle className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <div className="text-blue-400 font-medium mb-1">Butuh Bantuan?</div>
                <div className="text-white/70 text-sm">
                  Jika ada kendala dengan withdraw, silakan hubungi tim support kami melalui:
                </div>
                <div className="flex items-center gap-4 mt-2 text-sm">
                  <span className="text-white/60">{WITHDRAWAL_SUPPORT_MESSAGE}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ResponsiveDashboardLayout>
  )
}
