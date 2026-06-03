'use client'

import { useState } from 'react'
import { Plus, Calendar, DollarSign, Trash2 } from 'lucide-react'
import { AddPlanModal } from './AddPlanModal'
import { EditPlanModal } from './EditPlanModal'
import { DeletePlanModal } from './DeletePlanModal'
import { PlanCard } from './PlanCard'
import { useSubscriptionPlans, type SubscriptionPlan } from '@/features/super-admin'

interface SubscriptionPlansManagerProps {
  initialPlans: SubscriptionPlan[]
}

export function SubscriptionPlansManager({ initialPlans }: SubscriptionPlansManagerProps) {
  const { data: plans = initialPlans } = useSubscriptionPlans(initialPlans)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null)

  const handleEditClick = (plan: SubscriptionPlan) => {
    setSelectedPlan(plan)
    setShowEditModal(true)
  }

  const handleDeleteClick = (plan: SubscriptionPlan) => {
    setSelectedPlan(plan)
    setShowDeleteModal(true)
  }

  const handleEditCancel = () => {
    setShowEditModal(false)
    setSelectedPlan(null)
  }

  const handleDeleteCancel = () => {
    setShowDeleteModal(false)
    setSelectedPlan(null)
  }

  const monthlyPlans = plans.filter((p: SubscriptionPlan) => p.billing_cycle === 'monthly')
  const yearlyPlans = plans.filter((p: SubscriptionPlan) => p.billing_cycle === 'yearly')
  const activePlansCount = plans.filter((p: SubscriptionPlan) => p.is_active).length
  const inactivePlansCount = plans.filter((p: SubscriptionPlan) => !p.is_active).length

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Manajemen Paket Subscription</h2>
          <p className="text-slate-400 text-sm mt-1">
            Kelola paket bulanan dan tahunan untuk sistem subscription
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-4 py-2 rounded-xl font-medium transition-all hover:shadow-lg"
        >
          <Plus className="w-4 h-4" />
          Tambah Paket Baru
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-500/20 rounded-lg flex items-center justify-center">
              <Calendar className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Paket Bulanan</p>
              <p className="text-white font-semibold">{monthlyPlans.length}</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center">
              <Calendar className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Paket Tahunan</p>
              <p className="text-white font-semibold">{yearlyPlans.length}</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-500/20 rounded-lg flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Paket Aktif</p>
              <p className="text-white font-semibold">{activePlansCount}</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-slate-500/20 rounded-lg flex items-center justify-center">
              <Trash2 className="w-5 h-5 text-slate-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Paket Nonaktif</p>
              <p className="text-white font-semibold">{inactivePlansCount}</p>
            </div>
          </div>
        </div>
      </div>

      {monthlyPlans.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-5 h-5 text-blue-400" />
            <h3 className="text-lg font-semibold text-white">Paket Bulanan</h3>
            <span className="text-slate-400 text-sm">({monthlyPlans.length} paket)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {monthlyPlans.map((plan: SubscriptionPlan) => (
              <PlanCard key={plan.id} plan={plan} onEditClick={handleEditClick} onDeleteClick={handleDeleteClick} />
            ))}
          </div>
        </div>
      )}

      {yearlyPlans.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-5 h-5 text-purple-400" />
            <h3 className="text-lg font-semibold text-white">Paket Tahunan</h3>
            <span className="text-slate-400 text-sm">({yearlyPlans.length} paket)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {yearlyPlans.map((plan: SubscriptionPlan) => (
              <PlanCard key={plan.id} plan={plan} onEditClick={handleEditClick} onDeleteClick={handleDeleteClick} />
            ))}
          </div>
        </div>
      )}

      {plans.length === 0 && (
        <div className="text-center py-12">
          <div className="w-16 h-16 bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-4">
            <Plus className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-white font-semibold mb-2">Belum Ada Paket Subscription</h3>
          <p className="text-slate-400 text-sm mb-6">
            Mulai dengan membuat paket subscription pertama untuk sistem Anda
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-6 py-3 rounded-xl font-medium transition-all hover:shadow-lg"
          >
            <Plus className="w-4 h-4" />
            Buat Paket Pertama
          </button>
        </div>
      )}

      {showAddModal && (
        <AddPlanModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          onSuccess={() => setShowAddModal(false)}
        />
      )}

      {showEditModal && selectedPlan && (
        <EditPlanModal
          isOpen={showEditModal}
          onClose={handleEditCancel}
          onSuccess={handleEditCancel}
          plan={selectedPlan}
        />
      )}

      {showDeleteModal && selectedPlan && (
        <DeletePlanModal
          plan={selectedPlan}
          onClose={handleDeleteCancel}
          onDeleteSuccess={handleDeleteCancel}
        />
      )}
    </div>
  )
}
