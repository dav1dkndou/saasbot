'use client'

import { X, AlertTriangle, Trash2 } from 'lucide-react'
import { useDeletePlan } from '@/features/super-admin'

interface Plan {
  id: string
  slug: string
  name: string
  price: number
  billing_cycle: string
}

interface DeletePlanModalProps {
  plan: Plan
  onClose: () => void
  onDeleteSuccess: () => void
}

export function DeletePlanModal({ plan, onClose, onDeleteSuccess }: DeletePlanModalProps) {
  const deletePlanMutation = useDeletePlan()

  const formatPrice = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(value)}`
  const billingLabel = plan.billing_cycle === 'monthly'
    ? 'bulan'
    : plan.billing_cycle === 'yearly'
      ? 'tahun'
      : 'selamanya'

  const handleDelete = async () => {
    try {
      await deletePlanMutation.mutateAsync(plan.id)
      onDeleteSuccess()
      onClose()
    } catch {
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-md mx-4 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-500/20 rounded-full flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <h3 className="text-lg font-semibold text-white">Hapus Plan</h3>
          </div>
          <button
            onClick={onClose}
            title="Tutup modal"
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-6">
          <p className="text-white/80 mb-4">
            Apakah Anda yakin ingin menghapus plan berikut?
          </p>

          <div className="bg-slate-900/50 border border-slate-600/50 rounded-xl p-4 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-white font-semibold">{plan.name}</h4>
                <p className="text-slate-400 text-sm">
                  {formatPrice(plan.price)}
                  <span className="text-slate-500">/{billingLabel}</span>
                </p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-red-500 to-red-600 rounded-xl flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-white" />
              </div>
            </div>
          </div>

          <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4">
            <p className="text-red-400 text-sm font-medium mb-2">
              Peringatan:
            </p>
            <ul className="text-red-300/80 text-xs space-y-1">
              <li>• Tindakan ini tidak dapat dibatalkan</li>
              <li>• Plan akan dihapus secara permanen dari sistem</li>
              <li>• Pastikan tidak ada langganan aktif yang menggunakan plan ini</li>
            </ul>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={deletePlanMutation.isPending}
            className="flex-1 px-4 py-3 bg-slate-700 hover:bg-slate-600 disabled:bg-slate-700/50 text-white rounded-xl font-medium transition-colors"
          >
            Batal
          </button>
          <button
            onClick={handleDelete}
            disabled={deletePlanMutation.isPending}
            className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 disabled:bg-red-600/50 text-white rounded-xl font-medium transition-colors flex items-center justify-center"
          >
            {deletePlanMutation.isPending ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                Menghapus...
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4 mr-2" />
                Hapus Plan
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
