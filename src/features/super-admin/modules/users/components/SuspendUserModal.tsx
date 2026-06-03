'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, AlertTriangle, ShieldCheck } from 'lucide-react'
import { useSuspendUser } from '@/features/super-admin'

interface SuspendUserModalProps {
  isOpen: boolean
  onClose: () => void
  userId: string
  userEmail: string
  currentStatus: string
  action: 'suspend' | 'unsuspend'
}

export function SuspendUserModal({
  isOpen,
  onClose,
  userId,
  userEmail,
  currentStatus,
  action
}: SuspendUserModalProps) {
  const [mounted, setMounted] = useState(false)
  const suspendMutation = useSuspendUser()

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleSubmit = async () => {
    try {
      await suspendMutation.mutateAsync({ userId, action })
      onClose()
      setTimeout(() => {
        window.location.reload()
      }, 1000)
    } catch {
      return
    }
  }

  const info = useMemo(() => {
    if (action === 'suspend') {
      return {
        title: 'Suspend User',
        description: `Suspend akses untuk ${userEmail}`,
        icon: <AlertTriangle className="w-5 h-5 text-red-400" />,
        details: [
          'User akan kehilangan akses ke dashboard',
          'Semua bot user akan dinonaktifkan',
          'User akan dipaksa logout dari semua device',
          'User tidak bisa login sampai di-unsuspend',
          'Subscription tetap berjalan (tidak dibatalkan)'
        ],
        buttonText: 'Suspend User',
        buttonClass: 'bg-red-600 hover:bg-red-700 text-white',
        warningText: 'Tindakan ini akan memblokir akses user secara langsung. User tidak akan bisa menggunakan layanan sampai di-unsuspend.',
        borderColor: 'border-red-500/30',
        bgColor: 'bg-red-500/10'
      }
    }

    return {
      title: 'Unsuspend User',
      description: `Kembalikan akses untuk ${userEmail}`,
      icon: <ShieldCheck className="w-5 h-5 text-green-400" />,
      details: [
        'User mendapat kembali akses ke dashboard',
        'Bot yang sebelumnya aktif akan dikembalikan',
        'User bisa login kembali',
        'Subscription kembali normal',
        'Semua fitur tersedia kembali'
      ],
      buttonText: 'Unsuspend User',
      buttonClass: 'bg-green-600 hover:bg-green-700 text-white',
      warningText: 'User akan langsung mendapat akses kembali ke semua fitur yang tersedia sesuai subscription mereka.',
      borderColor: 'border-green-500/30',
      bgColor: 'bg-green-500/10'
    }
  }, [action, userEmail])

  if (!isOpen || !mounted) return null

  const modalContent = (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-slate-900 rounded-xl sm:rounded-2xl border border-slate-700/50 w-full max-w-sm sm:max-w-md lg:max-w-lg shadow-2xl max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-700/50">
          <h2 className="text-lg sm:text-xl font-bold text-white pr-2">{info.title}</h2>
          <button
            onClick={onClose}
            className="p-1.5 sm:p-2 hover:bg-slate-800 rounded-lg transition-colors flex-shrink-0"
            disabled={suspendMutation.isPending}
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
          <div className="bg-slate-800/50 rounded-xl p-3 sm:p-4 border border-slate-700/30">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white font-medium text-sm sm:text-base flex-shrink-0">
                {userEmail.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-white font-medium text-sm sm:text-base truncate">{userEmail}</div>
                <div className="text-xs text-slate-400">
                  Current Status: {currentStatus?.toUpperCase() || 'ACTIVE'}
                </div>
              </div>
            </div>
          </div>

          <div className="text-slate-300 text-sm">
            {info.description}
          </div>

          <div className={`rounded-xl p-3 sm:p-4 border ${info.borderColor} ${info.bgColor}`}>
            <div className="flex items-start space-x-2 sm:space-x-3 mb-3">
              {info.icon}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white mb-2">
                  {action === 'suspend' ? 'Konsekuensi Suspend:' : 'Benefit Unsuspend:'}
                </div>
                <ul className="text-xs sm:text-sm text-slate-300 space-y-1">
                  {info.details.map((detail, index) => (
                    <li key={index}>• {detail}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className={`border rounded-xl p-3 sm:p-4 ${info.borderColor} ${info.bgColor}`}>
            <div className="flex items-center space-x-2 mb-2">
              {info.icon}
              <span className="text-sm font-medium text-white">
                {action === 'suspend' ? 'Peringatan!' : 'Informasi'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300">
              {info.warningText}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 p-4 sm:p-6 border-t border-slate-700/50">
          <button
            onClick={onClose}
            className="px-4 py-2.5 sm:py-2 text-slate-400 hover:text-white transition-colors text-sm sm:text-base order-2 sm:order-1"
            disabled={suspendMutation.isPending}
          >
            Batal
          </button>
          <button
            onClick={handleSubmit}
            className={`px-4 sm:px-6 py-2.5 sm:py-2 rounded-lg font-medium transition-all flex items-center justify-center space-x-2 ${info.buttonClass} disabled:opacity-50 disabled:cursor-not-allowed text-sm sm:text-base order-1 sm:order-2`}
            disabled={suspendMutation.isPending}
          >
            {suspendMutation.isPending ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <>
                {info.icon}
                <span className="truncate">{info.buttonText}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )

  return createPortal(modalContent, document.body)
}
