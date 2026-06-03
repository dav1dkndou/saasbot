'use client'

import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { UserEditModal } from './UserEditModal'
import { useDeleteUser } from '@/features/super-admin'

interface UserTableActionsProps {
    userId: string
    authUserId: string
    trialUserId?: string
    userEmail: string
    fullName: string | null
    subscriptionStatus: string
    currentPlan: string
    availablePlans?: Array<{ slug: string; name: string }>
    isTrialActive?: boolean
    trialEndsAt?: string | null
    hasEverHadTrial?: boolean
}

export function UserTableActions({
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
}: UserTableActionsProps) {
    const [showEditModal, setShowEditModal] = useState(false)
    const deleteUserMutation = useDeleteUser()

    const handleDelete = async () => {
        if (!confirm(`Are you sure you want to delete user ${userEmail}? This action cannot be undone.`)) {
            return
        }

        try {
            await deleteUserMutation.mutateAsync(userId)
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
                    onClick={() => setShowEditModal(true)}
                    className="p-2 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 hover:bg-blue-600/30 hover:border-blue-500/50 transition-colors"
                    title="Edit user"
                >
                    <Pencil className="w-4 h-4" />
                </button>

                <button
                    onClick={handleDelete}
                    disabled={deleteUserMutation.isPending}
                    className="p-2 rounded-lg bg-red-600/20 text-red-400 border border-red-500/30 hover:bg-red-600/30 hover:border-red-500/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Delete user"
                >
                    {deleteUserMutation.isPending ? (
                        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                    ) : (
                        <Trash2 className="w-4 h-4" />
                    )}
                </button>
            </div>

            <UserEditModal
                isOpen={showEditModal}
                onClose={() => setShowEditModal(false)}
                userId={userId}
                authUserId={authUserId}
                trialUserId={trialUserId || authUserId}
                userEmail={userEmail}
                fullName={fullName}
                subscriptionStatus={subscriptionStatus}
                currentPlan={currentPlan}
                availablePlans={availablePlans}
                isTrialActive={isTrialActive}
                trialEndsAt={trialEndsAt}
                hasEverHadTrial={hasEverHadTrial}
            />
        </>
    )
}
