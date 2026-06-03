'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, User, Shield, Bell, Eye, EyeOff, Crown, AlertTriangle, Check } from 'lucide-react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { Database } from '@/lib/supabase'
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'
import { AvatarUpload } from './AvatarUpload'
import BankAccountSettings from './BankAccountSettings'
import { useSubscription } from '@/hooks/useSubscription'
import {
  useProfileStats,
  useRevenueStats,
  useNotificationSettings,
  useAutoRenewalSettings,
  useUpdateProfile,
  useCancelSubscription
} from '@/features/profile'
import { useBankAccountStatus } from '@/features/bank-account'


interface ProfileSettingsModalProps {
  isOpen: boolean
  onClose: () => void
  profile: ProfileInput | null
  onProfileUpdate: (updatedProfile: ProfileInput) => void
}

interface ProfileInput {
  id?: string
  email?: string
  full_name?: string
  phone?: string | null
  avatar_url?: string | null
  subscription_plan?: string
  subscription_status?: string
  subscription_expires_at?: string | null
  balance?: number
}

interface ProfileData {
  id: string
  email: string
  full_name: string
  phone: string | null
  avatar_url: string | null
  subscription_plan: string
  subscription_status: string
  subscription_expires_at: string | null
  balance: number
}



interface PasswordData {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

interface NotificationSettings {
  email_notifications: boolean
  push_notifications: boolean
  marketing_emails: boolean
}

export function ProfileSettingsModal({ isOpen, onClose, profile, onProfileUpdate }: ProfileSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'personal' | 'account' | 'subscription'>('personal')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [mounted, setMounted] = useState(false)

  // Form states
  const [profileData, setProfileData] = useState<ProfileData>({
    id: '',
    email: '',
    full_name: '',
    phone: '',
    avatar_url: '',
    subscription_plan: 'free',
    subscription_status: 'active',
    subscription_expires_at: null,
    balance: 0
  })

  const [passwordData, setPasswordData] = useState<PasswordData>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  })

  // Local state for form inputs that will be synced with hook data
  const [localNotificationSettings, setLocalNotificationSettings] = useState<NotificationSettings>({
    email_notifications: true,
    push_notifications: true,
    marketing_emails: false
  })
  const [localAutoRenewal, setLocalAutoRenewal] = useState(false)
  const [localPaymentMethod, setLocalPaymentMethod] = useState<'qris' | 'balance'>('qris')

  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [showEmailChangeConfirm, setShowEmailChangeConfirm] = useState(false)
  const [emailChangePassword, setEmailChangePassword] = useState('')
  const [showEmailChangePassword, setShowEmailChangePassword] = useState(false)
  const [originalEmail, setOriginalEmail] = useState('')

  const supabase = createClientComponentClient<Database>()

  // Use subscription hook to get accurate subscription data
  const subscription = useSubscription()

  // React Query hooks for data fetching
  const { data: bankAccountData } = useBankAccountStatus()
  const { stats: profileStats } = useProfileStats()
  const { stats: revenueStats } = useRevenueStats()
  const {
    settings: notificationSettings,
    update: updateNotifications,
    isUpdating: _isUpdatingNotifications
  } = useNotificationSettings()
  const { settings: autoRenewalSettings, update: updateAutoRenewal, isUpdating: _isUpdatingAutoRenewal } = useAutoRenewalSettings()
  const updateProfileMutation = useUpdateProfile()
  const cancelSubscriptionMutation = useCancelSubscription()

  // Derived state from hooks
  const bankOnboardingCompleted = bankAccountData?.completed || false

  // Handle client-side mounting for portal
  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])


  useEffect(() => {
    if (isOpen && profile) {
      setProfileData({
        id: profile.id || '',
        email: profile.email || '',
        full_name: profile.full_name || '',
        phone: profile.phone || '',
        avatar_url: profile.avatar_url || '',
        subscription_plan: profile.subscription_plan || 'free',
        subscription_status: profile.subscription_status || 'active',
        subscription_expires_at: profile.subscription_expires_at || null,
        balance: profile.balance || 0
      })
      setOriginalEmail(profile.email || '')
    }
  }, [isOpen, profile])

  // Sync notification settings from hook to local state (only on initial load or actual changes)
  useEffect(() => {
    if (notificationSettings) {
      // Only update if values actually changed to prevent infinite loop
      setLocalNotificationSettings(prev => {
        if (
          prev.email_notifications !== notificationSettings.email_notifications ||
          prev.push_notifications !== notificationSettings.push_notifications ||
          prev.marketing_emails !== notificationSettings.marketing_emails
        ) {
          return notificationSettings
        }
        return prev
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notificationSettings?.email_notifications, notificationSettings?.push_notifications, notificationSettings?.marketing_emails])

  // Sync auto-renewal settings from hook to local state
  useEffect(() => {
    if (autoRenewalSettings) {
      setLocalAutoRenewal(prev => prev !== autoRenewalSettings.enabled ? autoRenewalSettings.enabled : prev)
      setLocalPaymentMethod(prev => prev !== autoRenewalSettings.payment_method ? autoRenewalSettings.payment_method : prev)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRenewalSettings?.enabled, autoRenewalSettings?.payment_method])

  // Clear message after 5 seconds
  useEffect(() => {
    if (!message) return

    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])


  // Handle ESC key
  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        onClose()
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleEscKey)
      document.body.style.overflow = 'hidden'
    }

    return () => {
      document.removeEventListener('keydown', handleEscKey)
      document.body.style.overflow = 'unset'
    }
  }, [isOpen, onClose])

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text })
  }

  const handlePersonalInfoSave = async () => {
    // Check if email is being changed - require password confirmation
    if (profileData.email !== originalEmail) {
      setShowEmailChangeConfirm(true)
      return
    }

    await saveProfileData()
  }

  const handleEmailChangeConfirm = async () => {
    if (!emailChangePassword) {
      showMessage('error', 'Masukkan password untuk konfirmasi')
      return
    }

    setShowEmailChangeConfirm(false)
    await saveProfileData(emailChangePassword)
    setEmailChangePassword('')
    setShowEmailChangePassword(false)
  }

  const saveProfileData = async (password?: string) => {
    try {
      setLoading(true)

      const result = await updateProfileMutation.mutateAsync({
        full_name: profileData.full_name,
        phone: profileData.phone ?? undefined,
        email: profileData.email,
        password: password
      })

      if (result.emailChanged) {
        showMessage('success', 'Email berhasil diubah! Silakan logout dan login kembali dengan email baru.')
        setOriginalEmail(profileData.email)
      } else {
        showMessage('success', 'Profile updated successfully!')
      }
      if (result.profile) {
        onProfileUpdate(result.profile)
      }

      // Log activity
      const logger = new ActivityLogger()
      await logger.log({
        user_id: profileData.id,
        action: ActivityTypes.PROFILE_UPDATE,
        resource_type: ResourceTypes.USER,
        description: 'Updated personal information',
        metadata: { updated_fields: ['full_name', 'phone', 'email'] }
      })
    } catch (error) {
      console.error('Error updating profile:', error)
      showMessage('error', 'An error occurred while updating profile')
    } finally {
      setLoading(false)
    }
  }

  const handlePasswordChange = async () => {
    try {
      if (passwordData.newPassword !== passwordData.confirmPassword) {
        showMessage('error', 'New passwords do not match')
        return
      }

      if (passwordData.newPassword.length < 6) {
        showMessage('error', 'Password must be at least 6 characters long')
        return
      }

      setLoading(true)

      const { error } = await supabase.auth.updateUser({
        password: passwordData.newPassword
      })

      if (error) {
        showMessage('error', error.message)
      } else {
        showMessage('success', 'Password updated successfully!')
        setPasswordData({
          currentPassword: '',
          newPassword: '',
          confirmPassword: ''
        })

        // Log activity
        const logger = new ActivityLogger()
        await logger.log({
          user_id: profileData.id,
          action: ActivityTypes.PROFILE_UPDATE,
          resource_type: ResourceTypes.AUTHENTICATION,
          description: 'Changed password',
          metadata: { action: 'password_change' }
        })
      }
    } catch (error) {
      console.error('Error changing password:', error)
      showMessage('error', 'An error occurred while changing password')
    } finally {
      setLoading(false)
    }
  }

  const handleNotificationSettingsSave = async () => {
    try {
      await updateNotifications(localNotificationSettings)
    } catch (_error) {
      // Error handled by mutation hook
    }
  }

  const handleAutoRenewalSave = async () => {
    try {
      await updateAutoRenewal({
        enabled: localAutoRenewal,
        payment_method: localPaymentMethod
      })
    } catch (_error) {
      // Error handled by mutation hook
    }
  }

  const handleCancelPlan = async () => {
    try {
      await cancelSubscriptionMutation.mutateAsync(profileData.id)
      setShowCancelConfirm(false)
      setProfileData(prev => ({ ...prev, subscription_status: 'cancelled' }))

      // Log activity (optional)
      try {
        const logger = new ActivityLogger()
        await logger.log({
          user_id: profileData.id,
          action: ActivityTypes.SUBSCRIPTION_CANCEL,
          resource_type: ResourceTypes.SUBSCRIPTION,
          description: 'Cancelled subscription plan',
          metadata: { plan: profileData.subscription_plan }
        })
      } catch (_logError) {
        // Don't fail the main operation if logging fails
      }
    } catch (_error) {
      // Error handled by mutation hook
    }
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'No expiry date'

    try {
      const date = new Date(dateString)
      // Check if date is valid
      if (isNaN(date.getTime())) {
        return 'Invalid date'
      }

      return date.toLocaleDateString('id-ID', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    } catch (error) {
      console.error('Error formatting date:', error)
      return 'Invalid date'
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount)
  }

  const getPlanDisplayName = (plan: string) => {
    const planNames: Record<string, string> = {
      'free': 'Free',
      'basic': 'Basic',
      'pro': 'Pro',
      'enterprise': 'Enterprise'
    }
    return planNames[plan] || plan
  }

  const getPlanColor = (plan: string) => {
    const colors: Record<string, string> = {
      'free': 'text-slate-400',
      'basic': 'text-blue-400',
      'pro': 'text-purple-400',
      'enterprise': 'text-orange-400'
    }
    return colors[plan] || 'text-slate-400'
  }

  // Handle backdrop click to close modal
  const handleBackdropClick = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) {
      onClose()
    }
  }

  // Don't render on server-side or if not mounted
  if (!mounted || !isOpen) return null

  // Create portal to render modal outside of current DOM tree
  return createPortal(
    <>
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[999999] p-4"
        onClick={handleBackdropClick}
      >
        <div className="bg-slate-800/95 backdrop-blur-md border border-slate-600/50 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[95vh] overflow-hidden flex flex-col">
          <style jsx>{`
          .scrollbar-hide {
            -ms-overflow-style: none;  /* Internet Explorer 10+ */
            scrollbar-width: none;  /* Firefox */
          }
          .scrollbar-hide::-webkit-scrollbar { 
            display: none;  /* Safari and Chrome */
          }
        `}</style>
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-600/50 flex-shrink-0">
            <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <User className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" />
              Profile Settings
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-white/60 hover:text-white hover:bg-slate-700/50 rounded-xl transition-all duration-200"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Message */}
          {message && (
            <div className={`mx-3 sm:mx-6 mt-3 sm:mt-4 p-3 rounded-xl border ${message.type === 'success'
              ? 'bg-green-500/10 border-green-500/20 text-green-300'
              : 'bg-red-500/10 border-red-500/20 text-red-300'
              }`}>
              <div className="flex items-start gap-2">
                {message.type === 'success' ? (
                  <Check className="w-4 h-4 flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                )}
                <span className="text-xs sm:text-sm">{message.text}</span>
              </div>
            </div>
          )}

          {/* Tab Navigation */}
          <div className="px-3 sm:px-6 pt-3 sm:pt-4 pb-0">
            {/* Mobile: Full width tabs */}
            <div className="sm:hidden">
              <div className="flex gap-1 bg-slate-700/30 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('personal')}
                  className={`flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg transition-colors ${activeTab === 'personal'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  <User className="w-4 h-4" />
                  <span className="text-xs font-medium">Personal</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('account')}
                  className={`flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg transition-colors ${activeTab === 'account'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  <Shield className="w-4 h-4" />
                  <span className="text-xs font-medium">Security</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('subscription')}
                  className={`flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg transition-colors ${activeTab === 'subscription'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  <Crown className="w-4 h-4" />
                  <span className="text-xs font-medium">Subscript</span>
                </button>
              </div>
            </div>

            {/* Desktop: Normal tabs */}
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('personal')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${activeTab === 'personal'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
                  }`}
              >
                <User className="w-4 h-4" />
                Personal Info
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('account')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${activeTab === 'account'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
                  }`}
              >
                <Shield className="w-4 h-4" />
                Account & Security
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('subscription')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${activeTab === 'subscription'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
                  }`}
              >
                <Crown className="w-4 h-4" />
                Subscription
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-6">
            {activeTab === 'personal' && (
              <div className="space-y-4 sm:space-y-6">
                <h3 className="text-base sm:text-lg font-semibold text-white mb-3 sm:mb-4">Personal Information</h3>

                {/* Avatar Section */}
                <div className="p-3 sm:p-4 bg-slate-700/30 rounded-xl">
                  <h4 className="text-sm sm:text-base text-white font-medium mb-3 sm:mb-4">Profile Photo</h4>
                  <AvatarUpload
                    currentAvatar={profileData.avatar_url}
                    fullName={profileData.full_name}
                    onAvatarUpdate={(avatarUrl) => {
                      setProfileData(prev => ({ ...prev, avatar_url: avatarUrl }))
                      // Update parent component
                      onProfileUpdate({ ...profile, avatar_url: avatarUrl })
                    }}
                    disabled={loading}
                  />
                </div>

                {/* Form Fields */}
                <div className="space-y-3 sm:space-y-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-slate-300 mb-1.5 sm:mb-2">
                      Full Name
                      {bankOnboardingCompleted && (
                        <span className="text-orange-400 text-xs ml-1 sm:ml-2 block sm:inline mt-1 sm:mt-0">
                          Tidak dapat diubah setelah verifikasi rekening bank
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={profileData.full_name}
                      onChange={(e) => setProfileData(prev => ({ ...prev, full_name: e.target.value }))}
                      disabled={bankOnboardingCompleted}
                      className={`w-full px-3 sm:px-4 py-2.5 sm:py-2 text-sm sm:text-base border rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 ${bankOnboardingCompleted
                        ? 'bg-slate-800/50 border-slate-700 cursor-not-allowed opacity-60'
                        : 'bg-slate-700/50 border-slate-600'
                        }`}
                      placeholder="Enter your full name"
                    />
                    {bankOnboardingCompleted && (
                      <p className="text-slate-400 text-xs mt-1">
                        Nama tidak dapat diubah karena sudah terverifikasi dengan rekening bank
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-slate-300 mb-1.5 sm:mb-2">Email Address</label>
                    <input
                      type="email"
                      value={profileData.email}
                      onChange={(e) => setProfileData(prev => ({ ...prev, email: e.target.value }))}
                      className="w-full px-3 sm:px-4 py-2.5 sm:py-2 text-sm sm:text-base bg-slate-700/50 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Enter your email"
                    />
                  </div>

                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-slate-300 mb-1.5 sm:mb-2">Phone Number</label>
                    <input
                      type="tel"
                      value={profileData.phone || ''}
                      onChange={(e) => setProfileData(prev => ({ ...prev, phone: e.target.value }))}
                      className="w-full px-3 sm:px-4 py-2.5 sm:py-2 text-sm sm:text-base bg-slate-700/50 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Enter your phone number"
                    />
                  </div>
                </div>

                {/* Save Button */}
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handlePersonalInfoSave}
                    disabled={loading}
                    className="w-full sm:w-auto px-6 py-2.5 sm:py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm sm:text-base font-medium rounded-xl transition-colors"
                  >
                    {loading ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'account' && (
              <div className="space-y-4 sm:space-y-6">
                <h3 className="text-base sm:text-lg font-semibold text-white mb-3 sm:mb-4">Account & Security</h3>

                {/* Change Password */}
                <div className="p-3 sm:p-4 bg-slate-700/30 rounded-xl">
                  <h4 className="text-sm sm:text-base text-white font-medium mb-3 sm:mb-4">Change Password</h4>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">Current Password</label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={passwordData.currentPassword}
                          onChange={(e) => setPasswordData(prev => ({ ...prev, currentPassword: e.target.value }))}
                          className="w-full px-4 py-2 pr-10 bg-slate-700/50 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Enter current password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">New Password</label>
                      <div className="relative">
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          value={passwordData.newPassword}
                          onChange={(e) => setPasswordData(prev => ({ ...prev, newPassword: e.target.value }))}
                          className="w-full px-4 py-2 pr-10 bg-slate-700/50 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Enter new password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">Confirm New Password</label>
                      <div className="relative">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={passwordData.confirmPassword}
                          onChange={(e) => setPasswordData(prev => ({ ...prev, confirmPassword: e.target.value }))}
                          className="w-full px-4 py-2 pr-10 bg-slate-700/50 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Confirm new password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handlePasswordChange}
                      disabled={loading || !passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword}
                      className="w-full px-4 py-3 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 disabled:from-gray-500 disabled:to-gray-600 disabled:cursor-not-allowed text-white rounded-xl transition-all duration-200 font-medium"
                    >
                      {loading ? (
                        <div className="flex items-center justify-center gap-2">
                          <div className="w-4 h-4 border border-white border-t-transparent rounded-full animate-spin" />
                          <span>Updating Password...</span>
                        </div>
                      ) : (
                        'Update Password'
                      )}
                    </button>
                  </div>
                </div>

                {/* Notification Settings */}
                <div className="p-4 bg-slate-700/30 rounded-xl">
                  <h4 className="text-white font-medium mb-4 flex items-center gap-2">
                    <Bell className="w-4 h-4" />
                    Notification Preferences
                  </h4>
                  <div className="space-y-4">
                    {/* Email Notifications */}
                    <div className="flex items-start gap-4">
                      <div className="relative">
                        <input
                          type="checkbox"
                          id="email-notifications"
                          checked={localNotificationSettings.email_notifications}
                          onChange={(e) => setLocalNotificationSettings(prev => ({ ...prev, email_notifications: e.target.checked }))}
                          className="sr-only peer"
                        />
                        <label
                          htmlFor="email-notifications"
                          className="relative flex items-center justify-center w-5 h-5 bg-slate-700/50 border-2 border-slate-600/50 rounded-lg cursor-pointer transition-all duration-200 hover:scale-105 hover:border-blue-500/50 peer-checked:bg-blue-500 peer-checked:border-blue-500 peer-focus:ring-2 peer-focus:ring-blue-500/50"
                        >
                          <svg className={`w-3 h-3 text-white transition-all duration-200 ${localNotificationSettings.email_notifications ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        </label>
                      </div>
                      <div className="flex-1">
                        <label htmlFor="email-notifications" className="block font-medium text-white cursor-pointer hover:text-blue-400 transition-colors">
                          Email Notifications
                        </label>
                        <p className="text-sm text-slate-400 mt-1">Receive important updates and notifications via email</p>
                      </div>
                    </div>

                    {/* Push Notifications */}
                    <div className="flex items-start gap-4">
                      <div className="relative">
                        <input
                          type="checkbox"
                          id="push-notifications"
                          checked={localNotificationSettings.push_notifications}
                          onChange={(e) => setLocalNotificationSettings(prev => ({ ...prev, push_notifications: e.target.checked }))}
                          className="sr-only peer"
                        />
                        <label
                          htmlFor="push-notifications"
                          className="relative flex items-center justify-center w-5 h-5 bg-slate-700/50 border-2 border-slate-600/50 rounded-lg cursor-pointer transition-all duration-200 hover:scale-105 hover:border-blue-500/50 peer-checked:bg-blue-500 peer-checked:border-blue-500 peer-focus:ring-2 peer-focus:ring-blue-500/50"
                        >
                          <svg className={`w-3 h-3 text-white transition-all duration-200 ${localNotificationSettings.push_notifications ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        </label>
                      </div>
                      <div className="flex-1">
                        <label htmlFor="push-notifications" className="block font-medium text-white cursor-pointer hover:text-blue-400 transition-colors">
                          Push Notifications
                        </label>
                        <p className="text-sm text-slate-400 mt-1">Get real-time notifications in your browser</p>
                      </div>
                    </div>

                    {/* Marketing Emails */}
                    <div className="flex items-start gap-4">
                      <div className="relative">
                        <input
                          type="checkbox"
                          id="marketing-emails"
                          checked={localNotificationSettings.marketing_emails}
                          onChange={(e) => setLocalNotificationSettings(prev => ({ ...prev, marketing_emails: e.target.checked }))}
                          className="sr-only peer"
                        />
                        <label
                          htmlFor="marketing-emails"
                          className="relative flex items-center justify-center w-5 h-5 bg-slate-700/50 border-2 border-slate-600/50 rounded-lg cursor-pointer transition-all duration-200 hover:scale-105 hover:border-orange-500/50 peer-checked:bg-orange-500 peer-checked:border-orange-500 peer-focus:ring-2 peer-focus:ring-orange-500/50"
                        >
                          <svg className={`w-3 h-3 text-white transition-all duration-200 ${localNotificationSettings.marketing_emails ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        </label>
                      </div>
                      <div className="flex-1">
                        <label htmlFor="marketing-emails" className="block font-medium text-white cursor-pointer hover:text-orange-400 transition-colors">
                          Marketing Emails
                        </label>
                        <p className="text-sm text-slate-400 mt-1">Receive promotional content and feature updates</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end mt-4">
                    <button
                      type="button"
                      onClick={handleNotificationSettingsSave}
                      disabled={loading}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl transition-colors"
                    >
                      {loading ? 'Saving...' : 'Save Notification Settings'}
                    </button>
                  </div>
                </div>

                {/* Bank Account Settings */}
                <div className="p-3 sm:p-4 bg-slate-700/30 rounded-xl">
                  <BankAccountSettings userFullName={profileData.full_name} />
                </div>
              </div>
            )}

            {activeTab === 'subscription' && (
              <div className="space-y-6">
                <h3 className="text-lg font-semibold text-white mb-4">Subscription Management</h3>

                {/* Current Plan */}
                <div className="p-4 bg-slate-700/30 rounded-xl">
                  <h4 className="text-white font-medium mb-4"> Current Plan</h4>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Crown className={`w-5 h-5 ${getPlanColor(subscription.planSlug || 'free')}`} />
                        <span className={`font-semibold ${getPlanColor(subscription.planSlug || 'free')}`}>
                          {subscription.planName || 'Free'}
                        </span>
                        {subscription.isOnTrial && (
                          <span className="px-2 py-1 bg-green-500/20 text-green-300 text-xs rounded-full">
                            Trial ({subscription.daysUntilTrialEnd} hari tersisa)
                          </span>
                        )}
                        {!subscription.hasSubscription && !subscription.isOnTrial && (
                          <span className="px-2 py-1 bg-slate-600 text-slate-300 text-xs rounded-full">
                            Free Forever
                          </span>
                        )}
                      </div>
                      <p className="text-slate-400 text-sm mt-1">
                        {!subscription.hasSubscription && !subscription.isOnTrial
                          ? 'No expiry - Free plan'
                          : subscription.status?.subscription?.billing?.nextDate
                            ? `Expires: ${formatDate(String(subscription.status.subscription.billing.nextDate))}`
                            : subscription.isOnTrial && subscription.status?.subscription?.trial?.endsAt
                              ? `Trial ends: ${formatDate(String(subscription.status.subscription.trial.endsAt))}`
                              : 'Active subscription'
                        }
                      </p>
                      <p className="text-slate-400 text-sm">
                        Status: <span className={`capitalize ${subscription.hasSubscription || subscription.isOnTrial ? 'text-green-400' :
                          'text-slate-400'
                          }`}>{subscription.hasSubscription || subscription.isOnTrial ? 'Active' : 'Inactive'}</span>
                      </p>
                    </div>
                    {subscription.hasSubscription && (
                      <button
                        type="button"
                        onClick={() => setShowCancelConfirm(true)}
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl transition-colors"
                      >
                        Cancel Plan
                      </button>
                    )}
                  </div>
                </div>

                {/* Usage Statistics */}
                <div className="p-4 bg-slate-700/30 rounded-xl">
                  <h4 className="text-white font-medium mb-4">Usage Statistics</h4>

                  {/* Main Stats Grid */}
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-400">{profileStats.activeBots}</div>
                      <div className="text-slate-400 text-sm">Active Bots</div>
                      {profileStats.activeBots === 0 && (
                        <p className="text-xs text-slate-500 mt-1">Create your first bot</p>
                      )}
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-green-400">{formatCurrency(revenueStats.availableRevenue)}</div>
                      <div className="text-slate-400 text-sm">Available Revenue</div>
                      {revenueStats.availableRevenue === 0 && (
                        <p className="text-xs text-slate-500 mt-1">Start selling to earn</p>
                      )}
                    </div>
                  </div>

                  {/* Additional Stats */}
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="text-center">
                      <div className="text-lg font-semibold text-purple-400">{profileStats.totalStores}</div>
                      <div className="text-slate-400 text-xs">Total Stores</div>
                      {profileStats.totalStores === 0 && (
                        <p className="text-xs text-slate-500 mt-1">Create your store</p>
                      )}
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-semibold text-orange-400">{profileStats.totalProducts}</div>
                      <div className="text-slate-400 text-xs">Total Products</div>
                      {profileStats.totalProducts === 0 && (
                        <p className="text-xs text-slate-500 mt-1">Add products to sell</p>
                      )}
                    </div>
                  </div>

                  {/* Getting Started Tips */}
                  {profileStats.activeBots === 0 && profileStats.totalStores === 0 && (
                    <div className="mb-4 p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-blue-400"></span>
                        <span className="text-blue-400 font-medium text-sm">Getting Started</span>
                      </div>
                      <p className="text-slate-300 text-xs">
                        Create your first store and bot to start selling products through Telegram!
                      </p>
                    </div>
                  )}

                  {/* Revenue Details */}
                  <div className="pt-4 border-t border-slate-600/50">
                    <div className="grid grid-cols-1 gap-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Total Revenue:</span>
                        <span className="text-white">{formatCurrency(revenueStats.totalRevenue)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Total Withdrawn:</span>
                        <span className="text-white">{formatCurrency(revenueStats.totalWithdrawn)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Orders This Month:</span>
                        <span className="text-cyan-400">{profileStats.ordersThisMonth}</span>
                      </div>
                      {revenueStats.pendingWithdraw > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Pending Withdrawal:</span>
                          <span className="text-orange-400">{formatCurrency(revenueStats.pendingWithdraw)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Auto-Renewal Settings */}
                {profileData.subscription_plan !== 'free' && (
                  <div className="p-4 bg-slate-700/30 rounded-xl">
                    <h4 className="text-white font-medium mb-4">Auto-Renewal Settings</h4>

                    <div className="space-y-6">
                      {/* Auto-Renewal Toggle */}
                      <div className="flex items-start gap-4">
                        <div className="relative">
                          <input
                            type="checkbox"
                            id="auto-renewal"
                            checked={localAutoRenewal}
                            onChange={(e) => setLocalAutoRenewal(e.target.checked)}
                            className="sr-only peer"
                          />
                          <label
                            htmlFor="auto-renewal"
                            className="relative flex items-center justify-center w-5 h-5 bg-slate-700/50 border-2 border-slate-600/50 rounded-lg cursor-pointer transition-all duration-200 hover:scale-105 hover:border-green-500/50 peer-checked:bg-green-500 peer-checked:border-green-500 peer-focus:ring-2 peer-focus:ring-green-500/50"
                          >
                            <svg className={`w-3 h-3 text-white transition-all duration-200 ${localAutoRenewal ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          </label>
                        </div>
                        <div className="flex-1">
                          <label htmlFor="auto-renewal" className="block font-medium text-white cursor-pointer hover:text-green-400 transition-colors">
                            Enable Auto-Renewal
                          </label>
                          <p className="text-sm text-slate-400 mt-1">Automatically renew your subscription before it expires</p>
                        </div>
                      </div>

                      {localAutoRenewal && (
                        <div className="ml-8 space-y-4">
                          <h5 className="text-white font-medium">Payment Method</h5>
                          <div className="space-y-4">
                            {/* QRIS Payment Option */}
                            <div className="flex items-start gap-4">
                              <div className="relative">
                                <input
                                  type="radio"
                                  id="payment-qris"
                                  name="localPaymentMethod"
                                  value="qris"
                                  checked={localPaymentMethod === 'qris'}
                                  onChange={(e) => setLocalPaymentMethod(e.target.value as 'qris' | 'balance')}
                                  className="sr-only peer"
                                />
                                <label
                                  htmlFor="payment-qris"
                                  className="relative flex items-center justify-center w-5 h-5 bg-slate-700/50 border-2 border-slate-600/50 rounded-full cursor-pointer transition-all duration-200 hover:scale-105 hover:border-blue-500/50 peer-checked:bg-blue-500/20 peer-checked:border-blue-500 peer-focus:ring-2 peer-focus:ring-blue-500/50"
                                >
                                  <div className={`w-2.5 h-2.5 bg-blue-500 rounded-full transition-all duration-200 ${localPaymentMethod === 'qris' ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} />
                                </label>
                              </div>
                              <div className="flex-1">
                                <label htmlFor="payment-qris" className="flex items-center gap-2 font-medium text-white cursor-pointer hover:text-blue-400 transition-colors">
                                  <span className="text-blue-400"></span>
                                  Pay with QRIS
                                </label>
                                <p className="text-sm text-slate-400 mt-1">Automatically pay using QRIS</p>
                              </div>
                            </div>

                            {/* Revenue Balance Payment Option */}
                            <div className="flex items-start gap-4">
                              <div className="relative">
                                <input
                                  type="radio"
                                  id="payment-balance"
                                  name="localPaymentMethod"
                                  value="balance"
                                  checked={localPaymentMethod === 'balance'}
                                  onChange={(e) => setLocalPaymentMethod(e.target.value as 'qris' | 'balance')}
                                  disabled={revenueStats.availableRevenue < 50000}
                                  className="sr-only peer"
                                />
                                <label
                                  htmlFor="payment-balance"
                                  className={`relative flex items-center justify-center w-5 h-5 bg-slate-700/50 border-2 border-slate-600/50 rounded-full cursor-pointer transition-all duration-200 hover:scale-105 ${revenueStats.availableRevenue < 50000
                                    ? 'opacity-50 cursor-not-allowed'
                                    : 'hover:border-green-500/50 peer-checked:bg-green-500/20 peer-checked:border-green-500 peer-focus:ring-2 peer-focus:ring-green-500/50'
                                    }`}
                                >
                                  <div className={`w-2.5 h-2.5 bg-green-500 rounded-full transition-all duration-200 ${localPaymentMethod === 'balance' && revenueStats.availableRevenue >= 50000 ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} />
                                </label>
                              </div>
                              <div className="flex-1">
                                <label htmlFor="payment-balance" className={`flex items-center gap-2 font-medium cursor-pointer transition-colors ${revenueStats.availableRevenue < 50000
                                  ? 'text-slate-500 cursor-not-allowed'
                                  : 'text-white hover:text-green-400'
                                  }`}>
                                  <span className="text-green-400"></span>
                                  Use Revenue Balance ({formatCurrency(revenueStats.availableRevenue)})
                                </label>
                                <p className={`text-sm mt-1 ${revenueStats.availableRevenue < 50000
                                  ? 'text-red-400'
                                  : 'text-slate-400'
                                  }`}>
                                  {revenueStats.availableRevenue < 50000
                                    ? 'Saldo revenue tidak mencukupi untuk auto-renewal'
                                    : 'Pembayaran otomatis dari saldo revenue Anda'
                                  }
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end mt-4">
                        <button
                          type="button"
                          onClick={handleAutoRenewalSave}
                          disabled={loading}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl transition-colors"
                        >
                          {loading ? 'Saving...' : 'Save Auto-Renewal Settings'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cancel Plan Confirmation Modal */}
          {showCancelConfirm && (
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-10">
              <div className="bg-slate-800 border border-slate-600 rounded-2xl p-6 max-w-md w-full mx-4">
                <div className="flex items-center gap-3 mb-4">
                  <AlertTriangle className="w-6 h-6 text-red-400" />
                  <h3 className="text-lg font-semibold text-white">Cancel Plan</h3>
                </div>
                <p className="text-slate-300 mb-6">
                  Are you sure you want to cancel your {getPlanDisplayName(profileData.subscription_plan)} plan?
                  Your plan will remain active until {formatDate(profileData.subscription_expires_at)} and will not auto-renew.
                </p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCancelConfirm(false)}
                    className="flex-1 px-4 py-2 bg-slate-600 hover:bg-slate-500 text-white rounded-xl transition-colors"
                  >
                    Keep Plan
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelPlan}
                    disabled={loading}
                    className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl transition-colors"
                  >
                    {loading ? 'Cancelling...' : 'Cancel Plan'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Email Change Confirmation Modal */}
          {showEmailChangeConfirm && (
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-10 p-3">
              <div className="bg-slate-800 border border-slate-600 rounded-2xl p-4 sm:p-6 max-w-md w-full">
                <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-4">
                  <Shield className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400 flex-shrink-0" />
                  <h3 className="text-base sm:text-lg font-semibold text-white">Konfirmasi Ganti Email</h3>
                </div>
                <p className="text-sm sm:text-base text-slate-300 mb-3 sm:mb-4">
                  Anda akan mengganti email dari <span className="text-white font-medium break-all">{originalEmail}</span> ke <span className="text-blue-400 font-medium break-all">{profileData.email}</span>.
                </p>
                <p className="text-slate-400 text-xs sm:text-sm mb-3 sm:mb-4">
                  Masukkan password Anda untuk konfirmasi perubahan ini.
                </p>
                <div className="relative mb-4 sm:mb-6">
                  <input
                    type={showEmailChangePassword ? 'text' : 'password'}
                    value={emailChangePassword}
                    onChange={(e) => setEmailChangePassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full px-3 sm:px-4 py-2.5 sm:py-3 text-sm sm:text-base bg-slate-700 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 pr-12"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleEmailChangeConfirm()
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmailChangePassword(!showEmailChangePassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showEmailChangePassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                <div className="flex gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmailChangeConfirm(false)
                      setEmailChangePassword('')
                      setShowEmailChangePassword(false)
                      // Reset email to original
                      setProfileData(prev => ({ ...prev, email: originalEmail }))
                    }}
                    className="flex-1 px-3 sm:px-4 py-2.5 sm:py-2 text-sm sm:text-base bg-slate-600 hover:bg-slate-500 text-white rounded-xl transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleEmailChangeConfirm}
                    disabled={loading || !emailChangePassword}
                    className="flex-1 px-3 sm:px-4 py-2.5 sm:py-2 text-sm sm:text-base bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl transition-colors"
                  >
                    {loading ? 'Memproses...' : 'Konfirmasi'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>,
    document.body
  )
}
