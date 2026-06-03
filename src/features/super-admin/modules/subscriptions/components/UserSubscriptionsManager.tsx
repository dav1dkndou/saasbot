'use client'

import { useState } from 'react'
import { Edit, Users, UserCheck, UserX, Clock } from 'lucide-react'
import { EditSubscriptionModal } from './EditSubscriptionModal'

interface UserSubscription {
  id: string
  email: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
  created_at: string
}

interface UserSubscriptionsManagerProps {
  initialUsers: UserSubscription[]
}

const formatNumber = (value: number): string => {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

type SubscriptionUpdate = {
  id: string
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
}

export function UserSubscriptionsManager({ initialUsers }: UserSubscriptionsManagerProps) {
  const [users, setUsers] = useState<UserSubscription[]>(initialUsers)
  const [selectedUser, setSelectedUser] = useState<UserSubscription | null>(null)
  const [showEditModal, setShowEditModal] = useState(false)
  const [rollbackSnapshot, setRollbackSnapshot] = useState<UserSubscription[] | null>(null)

  const handleEditUser = (user: UserSubscription) => {
    setSelectedUser(user)
    setShowEditModal(true)
  }

  const getPlanBadgeClass = (plan: string) => {
    const normalized = (plan || '').toLowerCase()
    if (normalized.includes('pro')) return 'bg-purple-500/20 text-purple-400 border-purple-500/30'
    if (normalized.includes('basic')) return 'bg-blue-500/20 text-blue-400 border-blue-500/30'
    if (normalized.includes('free')) return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
    return 'bg-slate-500/20 text-slate-400 border-slate-500/30'
  }

  const applyUserPatch = (updatedUser: SubscriptionUpdate) => {
    setUsers(prev =>
      prev.map(user =>
        user.id === updatedUser.id
          ? {
            ...user,
            subscription_plan: updatedUser.subscription_plan,
            subscription_status: updatedUser.subscription_status,
            subscription_expires_at: updatedUser.subscription_expires_at
          }
          : user
      )
    )
  }

  const handleOptimisticUpdate = (updatedUser: SubscriptionUpdate) => {
    setRollbackSnapshot(users)
    applyUserPatch(updatedUser)
  }

  const handleRollback = () => {
    if (rollbackSnapshot) {
      setUsers(rollbackSnapshot)
      setRollbackSnapshot(null)
    }
  }

  const handleEditSuccess = (updatedUser: SubscriptionUpdate) => {
    applyUserPatch(updatedUser)
    setRollbackSnapshot(null)
    setShowEditModal(false)
    setSelectedUser(null)
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <UserCheck className="w-4 h-4 text-green-400" />
      case 'cancelled':
        return <UserX className="w-4 h-4 text-red-400" />
      case 'expired':
        return <Clock className="w-4 h-4 text-orange-400" />
      default:
        return <Users className="w-4 h-4 text-slate-400" />
    }
  }

  const activeUsers = users.filter(u => u.subscription_status === 'active').length
  const cancelledUsers = users.filter(u => u.subscription_status === 'cancelled').length
  const expiredUsers = users.filter(u => u.subscription_status === 'expired').length

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-500/20 rounded-lg flex items-center justify-center">
              <UserCheck className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Active</p>
              <p className="text-white font-semibold">{formatNumber(activeUsers)}</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-500/20 rounded-lg flex items-center justify-center">
              <UserX className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Cancelled</p>
              <p className="text-white font-semibold">{formatNumber(cancelledUsers)}</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-orange-500/20 rounded-lg flex items-center justify-center">
              <Clock className="w-5 h-5 text-orange-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Expired</p>
              <p className="text-white font-semibold">{formatNumber(expiredUsers)}</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-500/20 rounded-lg flex items-center justify-center">
              <Users className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Total Users</p>
              <p className="text-white font-semibold">{formatNumber(users.length)}</p>
            </div>
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-lg sm:text-xl font-semibold text-white mb-4">User Subscriptions</h2>
        <div className="rounded-2xl bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-slate-700/50">
            <h3 className="text-base sm:text-lg font-semibold text-white">Subscription Overview</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">Monitor user subscription status and details</p>
          </div>

          <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
            <table className="w-full text-xs sm:text-sm text-white min-w-[700px]">
              <thead className="bg-slate-900/50">
                <tr className="text-slate-300">
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Email</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Plan</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Status</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden md:table-cell">Expires</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden lg:table-cell">Registered</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-4 px-3 sm:px-6">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                          {user.email.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-white font-medium">{user.email}</div>
                          <div className="text-xs text-slate-400">User ID: {user.id.slice(0, 8)}...</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium border ${getPlanBadgeClass(user.subscription_plan)
                        }`}>
                        {user.subscription_plan || 'Free'}
                      </span>
                    </td>
                    <td className="py-4 px-3 sm:px-6">
                      <div className="flex items-center gap-2">
                        {getStatusIcon(user.subscription_status)}
                        <span className={`px-3 py-1 rounded-full text-xs font-medium border ${user.subscription_status === 'active'
                            ? 'bg-green-500/20 text-green-400 border-green-500/30'
                            : user.subscription_status === 'cancelled'
                              ? 'bg-red-500/20 text-red-400 border-red-500/30'
                              : user.subscription_status === 'expired'
                                ? 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                                : 'bg-slate-500/20 text-slate-400 border-slate-500/30'
                          }`}>
                          {user.subscription_status || 'Inactive'}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6 hidden md:table-cell">
                      <div className="text-slate-300 text-sm">
                        {user.subscription_expires_at ? new Date(user.subscription_expires_at).toLocaleDateString('id-ID') : '-'}
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6 hidden lg:table-cell">
                      <div className="text-slate-300 text-sm">
                        {new Date(user.created_at).toLocaleDateString('id-ID')}
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6">
                      <button
                        onClick={() => handleEditUser(user)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 border border-blue-500/30 rounded-lg transition-colors text-xs font-medium"
                        title="Edit subscription"
                      >
                        <Edit className="w-3 h-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {users.length === 0 && (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-4">
                <Users className="w-8 h-8 text-slate-400" />
              </div>
              <h3 className="text-white font-semibold mb-2">Belum Ada User</h3>
              <p className="text-slate-400 text-sm">
                Belum ada user yang terdaftar dalam sistem
              </p>
            </div>
          )}
        </div>
      </div>

      <EditSubscriptionModal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        onSuccess={handleEditSuccess}
        onOptimisticUpdate={handleOptimisticUpdate}
        onRollback={handleRollback}
        user={selectedUser}
      />
    </div>
  )
}
