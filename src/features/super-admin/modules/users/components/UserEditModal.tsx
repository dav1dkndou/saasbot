'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Eye, ShieldAlert, Sparkles, UserRound, Wand2, X } from 'lucide-react'
import { toast } from 'sonner'
import { UserDetailModal } from './UserDetailModal'
import { TrialManagementModal } from './TrialManagementModal'
import { SuspendUserModal } from './SuspendUserModal'
import { useChangePlan, useUpdateUser } from '@/features/super-admin'
import { apiInstance } from '@/lib/axios'

type PlanOption = { slug: string; name: string }

interface UserEditModalProps {
    isOpen: boolean
    onClose: () => void
    userId: string
    authUserId: string
    trialUserId: string
    userEmail: string
    fullName: string | null
    subscriptionStatus: string
    currentPlan: string
    availablePlans?: PlanOption[]
    isTrialActive?: boolean
    trialEndsAt?: string | null
    hasEverHadTrial?: boolean
}

export function UserEditModal({
    isOpen,
    onClose,
    userId,
    authUserId,
    trialUserId,
    userEmail,
    fullName,
    subscriptionStatus,
    currentPlan,
    availablePlans,
    isTrialActive = false,
    trialEndsAt = null,
    hasEverHadTrial = false
}: UserEditModalProps) {
    const [showDetailModal, setShowDetailModal] = useState(false)
    const [showTrialModal, setShowTrialModal] = useState(false)
    const [showSuspendModal, setShowSuspendModal] = useState(false)
    const [trialAction, setTrialAction] = useState<'activate' | 'deactivate'>('activate')
    const [suspendAction, setSuspendAction] = useState<'suspend' | 'unsuspend'>('suspend')
    const [editedName, setEditedName] = useState(fullName || '')
    const [editedEmail, setEditedEmail] = useState(userEmail)
    const [newPassword, setNewPassword] = useState('')
    const [mounted, setMounted] = useState(false)
    const [planOptions, setPlanOptions] = useState<PlanOption[]>(availablePlans || [])
    const [planLoading, setPlanLoading] = useState(false)

    const updateUserMutation = useUpdateUser()
    const changePlanMutation = useChangePlan()
    const isSuspended = subscriptionStatus === 'suspended'

    useEffect(() => {
        setMounted(true)
        return () => setMounted(false)
    }, [])

    useEffect(() => {
        if (isOpen) {
            setEditedName(fullName || '')
            setEditedEmail(userEmail)
            setNewPassword('')
        }
    }, [fullName, isOpen, userEmail])

    useEffect(() => {
        if (availablePlans?.length) {
            setPlanOptions(availablePlans)
        }
    }, [availablePlans])

    useEffect(() => {
        const fetchPlans = async () => {
            if (!isOpen || planOptions.length > 0) return

            setPlanLoading(true)
            try {
                const { data } = await apiInstance.get<Array<PlanOption & { is_active?: boolean }>>(
                    '/api/super-admin/subscriptions/plans'
                )

                const mappedPlans = (data || [])
                    .filter((plan) => plan.is_active !== false)
                    .map((plan) => ({ slug: plan.slug, name: plan.name }))

                setPlanOptions(mappedPlans)
            } catch {
                toast.error('Failed to load plans')
            } finally {
                setPlanLoading(false)
            }
        }

        void fetchPlans()
    }, [isOpen, planOptions.length])

    useEffect(() => {
        if (!isOpen) {
            document.body.style.overflow = 'unset'
            return
        }

        document.body.style.overflow = 'hidden'
        return () => {
            document.body.style.overflow = 'unset'
        }
    }, [isOpen])

    const isSamePlan = (selectedPlan: string) => {
        if (!selectedPlan) return false
        if (selectedPlan === currentPlan) return true

        return currentPlan.startsWith(`${selectedPlan}_`) || selectedPlan.startsWith(`${currentPlan}_`)
    }

    const handleSuspend = () => {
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

    const handleSaveChanges = async () => {
        if (newPassword.trim() && newPassword.length < 6) {
            toast.error('Password must be at least 6 characters')
            return
        }

        try {
            await updateUserMutation.mutateAsync({
                userId,
                authUserId,
                updates: {
                    fullName: editedName,
                    email: editedEmail,
                    ...(newPassword.trim() ? { password: newPassword } : {})
                }
            })

            setTimeout(() => {
                window.location.reload()
            }, 1000)
        } catch {
            return
        }
    }

    if (!isOpen || !mounted) return null

    const modalContent = (
        <>
            <div
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 overflow-y-auto"
                onClick={onClose}
            >
                <div
                    className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-2xl my-8 relative"
                    onClick={(event) => event.stopPropagation()}
                >
                    <div className="p-6 border-b border-slate-700">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xl font-bold text-white">Edit User</h2>
                            <button
                                type="button"
                                onClick={onClose}
                                className="p-1 text-slate-400 hover:text-white transition-colors"
                                title="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <p className="text-slate-400 text-sm mt-1">{userEmail}</p>
                    </div>

                    <div className="max-h-[calc(90vh-180px)] overflow-y-auto">
                        <div className="p-6 space-y-6">
                            <div className="space-y-4">
                                <h3 className="text-white font-semibold flex items-center gap-2">
                                    <UserRound className="w-5 h-5 text-blue-400" />
                                    Basic Information
                                </h3>

                                <div>
                                    <label className="block text-white/80 text-sm font-medium mb-2">Full Name</label>
                                    <input
                                        type="text"
                                        value={editedName}
                                        onChange={(event) => setEditedName(event.target.value)}
                                        className="w-full bg-slate-900/70 border border-slate-600/50 rounded-lg px-4 py-2.5 text-white focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors"
                                        placeholder="Enter full name"
                                    />
                                </div>

                                <div>
                                    <label className="block text-white/80 text-sm font-medium mb-2">Email</label>
                                    <input
                                        type="email"
                                        value={editedEmail}
                                        onChange={(event) => setEditedEmail(event.target.value)}
                                        className="w-full bg-slate-900/70 border border-slate-600/50 rounded-lg px-4 py-2.5 text-white focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors"
                                        placeholder="Enter email"
                                    />
                                    <p className="text-slate-400 text-xs mt-1">Email changes will require user re-verification</p>
                                </div>

                                <div>
                                    <label className="block text-white/80 text-sm font-medium mb-2">New Password (Optional)</label>
                                    <input
                                        type="password"
                                        value={newPassword}
                                        onChange={(event) => setNewPassword(event.target.value)}
                                        placeholder="Leave empty to keep current password"
                                        className="w-full bg-slate-900/70 border border-slate-600/50 rounded-lg px-4 py-2.5 text-white focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors"
                                    />
                                    <p className="text-slate-400 text-xs mt-1">Set a new password for this user (minimum 6 characters)</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h3 className="text-white font-semibold flex items-center gap-2">
                                    <Wand2 className="w-5 h-5 text-purple-400" />
                                    Quick Actions
                                </h3>

                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowDetailModal(true)}
                                        className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 hover:bg-blue-600/30 hover:border-blue-500/50 transition-colors"
                                    >
                                        <Eye className="w-4 h-4" />
                                        View Details
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleSuspend}
                                        className={`flex items-center justify-center gap-2 px-4 py-3 rounded-lg border transition-colors ${isSuspended
                                                ? 'bg-green-600/20 text-green-400 border-green-500/30 hover:bg-green-600/30 hover:border-green-500/50'
                                                : 'bg-red-600/20 text-red-400 border-red-500/30 hover:bg-red-600/30 hover:border-red-500/50'
                                            }`}
                                    >
                                        <ShieldAlert className="w-4 h-4" />
                                        {isSuspended ? 'Unsuspend' : 'Suspend'}
                                    </button>

                                    {isTrialActive ? (
                                        <button
                                            type="button"
                                            onClick={() => handleTrialAction('deactivate')}
                                            className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-orange-600/20 text-orange-400 border border-orange-500/30 hover:bg-orange-600/30 hover:border-orange-500/50 transition-colors"
                                        >
                                            <ShieldAlert className="w-4 h-4" />
                                            Stop Trial
                                        </button>
                                    ) : !hasEverHadTrial ? (
                                        <button
                                            type="button"
                                            onClick={() => handleTrialAction('activate')}
                                            className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600/30 hover:border-emerald-500/50 transition-colors"
                                        >
                                            <Sparkles className="w-4 h-4" />
                                            Give Trial
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleTrialAction('activate')}
                                            className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-yellow-600/20 text-yellow-400 border border-yellow-500/30 hover:bg-yellow-600/30 hover:border-yellow-500/50 transition-colors"
                                        >
                                            <Sparkles className="w-4 h-4" />
                                            Re-Trial
                                        </button>
                                    )}

                                    <div className="col-span-2">
                                        <label className="block text-white/80 text-sm font-medium mb-2">Change Plan</label>
                                        <select
                                            onChange={(event) => {
                                                const selectedPlan = event.target.value
                                                if (selectedPlan && !isSamePlan(selectedPlan)) {
                                                    void handleChangePlan(selectedPlan)
                                                }
                                            }}
                                            className="w-full bg-slate-900/70 border border-slate-600/50 rounded-lg px-4 py-2.5 text-white focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-colors"
                                            defaultValue=""
                                            disabled={planLoading || changePlanMutation.isPending}
                                        >
                                            <option value="" disabled>
                                                {planLoading ? 'Loading plans...' : 'Select new plan...'}
                                            </option>
                                            {planOptions.map((plan) => (
                                                <option key={plan.slug} value={plan.slug}>
                                                    {plan.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="p-6 border-t border-slate-700 flex gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-lg font-medium transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveChanges}
                            disabled={updateUserMutation.isPending}
                            className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            {updateUserMutation.isPending ? (
                                <>
                                    <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                    </svg>
                                    Saving...
                                </>
                            ) : (
                                'Save Changes'
                            )}
                        </button>
                    </div>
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
                userId={trialUserId}
                userEmail={userEmail}
                action={trialAction}
                isTrialActive={isTrialActive}
                trialEndsAt={trialEndsAt}
                hasEverHadTrial={hasEverHadTrial}
                currentPlan={currentPlan}
                availablePlans={planOptions}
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

    return typeof window !== 'undefined'
        ? createPortal(modalContent, document.body)
        : null
}
