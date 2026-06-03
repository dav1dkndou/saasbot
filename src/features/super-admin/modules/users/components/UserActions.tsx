'use client'

import { useState } from 'react'
import { Ban, Eye, RefreshCcw, ShieldCheck, Sparkles, StopCircle } from 'lucide-react'
import { UserDetailModal } from './UserDetailModal'
import { TrialManagementModal } from './TrialManagementModal'
import { SuspendUserModal } from './SuspendUserModal'
import { useChangePlan } from '@/features/super-admin'

interface UserActionsProps {
  userId: string
  userEmail: string
  subscriptionStatus: string
  currentPlan: string
  isTrialActive?: boolean
  trialEndsAt?: string | null
  hasEverHadTrial?: boolean
}

export default function UserActions({
  userId,
  userEmail,
  subscriptionStatus,
  currentPlan,
  isTrialActive = false,
  trialEndsAt = null,
  hasEverHadTrial = false
}: UserActionsProps) {
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [showTrialModal, setShowTrialModal] = useState(false)
  const [showSuspendModal, setShowSuspendModal] = useState(false)
  const [trialAction, setTrialAction] = useState<'activate' | 'deactivate'>('activate')
  const [suspendAction, setSuspendAction] = useState<'suspend' | 'unsuspend'>('suspend')
  const changePlanMutation = useChangePlan()
  const isSuspended = subscriptionStatus === 'suspended'

  const handleViewUser = () => {
    setShowDetailModal(true)
  }

  const handleSuspendUser = () => {
    setSuspendAction(isSuspended ? 'unsuspend' : 'suspend')
    setShowSuspendModal(true)
  }

  const handleTrialAction = (action: 'activate' | 'deactivate') => {
    setTrialAction(action)
    setShowTrialModal(true)
  }

  const handleChangePlan = async (newPlan: string) => {
    try {
      await changePlanMutation.mutateAsync({ userId, planSlug: newPlan })
      setTimeout(() => {
        window.location.reload()
      }, 1000)
    } catch {
      return
    }
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleViewUser}
          className="px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 text-xs font-medium hover:bg-blue-600/30 hover:border-blue-500/50 transition-colors flex items-center space-x-1"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>View</span>
        </button>

        <button
          type="button"
          onClick={handleSuspendUser}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center space-x-1 ${isSuspended
              ? 'bg-green-600/20 text-green-400 border border-green-500/30 hover:bg-green-600/30 hover:border-green-500/50'
              : 'bg-red-600/20 text-red-400 border border-red-500/30 hover:bg-red-600/30 hover:border-red-500/50'
            }`}
          title={isSuspended ? 'Unsuspend user dan kembalikan akses' : 'Suspend user dan blokir akses'}
        >
          {isSuspended ? <ShieldCheck className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
          <span>{isSuspended ? 'Unsuspend' : 'Suspend'}</span>
        </button>

        {isTrialActive ? (
          <button
            type="button"
            onClick={() => handleTrialAction('deactivate')}
            className="px-3 py-1.5 rounded-lg bg-orange-600/20 text-orange-400 border border-orange-500/30 text-xs font-medium hover:bg-orange-600/30 hover:border-orange-500/50 transition-colors flex items-center space-x-1"
            title="Hentikan trial yang sedang berjalan"
          >
            <StopCircle className="w-3.5 h-3.5" />
            <span>Stop Trial</span>
          </button>
        ) : !hasEverHadTrial ? (
          <button
            type="button"
            onClick={() => handleTrialAction('activate')}
            className="px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 text-xs font-medium hover:bg-emerald-600/30 hover:border-emerald-500/50 transition-colors flex items-center space-x-1"
            title="Berikan akses trial 7 hari"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Give Trial</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleTrialAction('activate')}
            className="px-3 py-1.5 rounded-lg bg-yellow-600/20 text-yellow-400 border border-yellow-500/30 text-xs font-medium hover:bg-yellow-600/30 hover:border-yellow-500/50 transition-colors flex items-center space-x-1"
            title="Berikan trial lagi (user sudah pernah trial sebelumnya)"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            <span>Re-Trial</span>
          </button>
        )}

        <div className="relative">
          <select
            title="Change user subscription plan"
            onChange={(event) => {
              const selectedValue = event.target.value
              if (selectedValue && selectedValue !== currentPlan) {
                void handleChangePlan(selectedValue)
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-purple-600/20 text-purple-400 border border-purple-500/30 text-xs font-medium hover:bg-purple-600/30 hover:border-purple-500/50 transition-colors appearance-none cursor-pointer min-w-[130px]"
            defaultValue=""
            disabled={changePlanMutation.isPending}
          >
            <option value="" disabled>Change Plan</option>
            <optgroup label="Monthly Plans" className="bg-slate-800">
              <option value="basic_monthly" className="bg-slate-800 text-white">Basic Monthly</option>
              <option value="pro_monthly" className="bg-slate-800 text-white">Pro Monthly</option>
            </optgroup>
            <optgroup label="Yearly Plans" className="bg-slate-800">
              <option value="basic_yearly" className="bg-slate-800 text-white">Basic Yearly</option>
              <option value="pro_yearly" className="bg-slate-800 text-white">Pro Yearly</option>
            </optgroup>
          </select>
        </div>
      </div>

      <UserDetailModal
        isOpen={showDetailModal}
        onClose={() => setShowDetailModal(false)}
        userId={userId}
        userEmail={userEmail}
      />

      <TrialManagementModal
        isOpen={showTrialModal}
        onClose={() => setShowTrialModal(false)}
        userId={userId}
        userEmail={userEmail}
        action={trialAction}
        isTrialActive={isTrialActive}
        trialEndsAt={trialEndsAt}
        hasEverHadTrial={hasEverHadTrial}
        currentPlan={currentPlan}
      />

      <SuspendUserModal
        isOpen={showSuspendModal}
        onClose={() => setShowSuspendModal(false)}
        userId={userId}
        userEmail={userEmail}
        currentStatus={subscriptionStatus}
        action={suspendAction}
      />
    </>
  )
}
