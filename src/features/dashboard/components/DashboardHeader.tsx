'use client'

import { Search, ChevronDown, User, Crown, Clock, Menu } from 'lucide-react'
import { useState, useCallback, useRef, useEffect } from 'react'
import { NotificationSystem } from './NotificationSystem'
import { performLogout } from '@/lib/auth-logout'
import { UpgradeModal } from '@/components/UpgradeModal'
import { DropdownPortal } from '@/components/Portal'
import { usePublicSystemSettings } from '@/features/system-setting'
import { ProfileSettingsModal } from '@/components/ProfileSettingsModal'
import { useSearch } from '@/hooks/useSearch'
import { SearchResults } from '@/components/SearchResults'
import { useTrial } from '@/hooks/useTrial'
import { usePlanInfo } from '@/contexts/plan-info'
import { useAuth } from '@/contexts/auth'
import Image from 'next/image'

const FREE_PLAN_LABEL = 'Free'
const SIDEBAR_TOGGLE_EVENT = 'toggle-dashboard-sidebar'
const DEFAULT_DROPDOWN_OFFSET = 8

const toTitleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

const getInitials = (name?: string | null, email?: string) => {
  const source = name?.trim() || email || ''
  if (!source) {
    return 'U'
  }

  const parts = source.trim().split(' ').filter(Boolean)
  if (parts.length >= 2 && parts[0]?.[0] && parts[parts.length - 1]?.[0]) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }

  return source[0]?.toUpperCase() || 'U'
}

export function DashboardHeader() {
  const [showProfile, setShowProfile] = useState(false)
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const [showProfileSettings, setShowProfileSettings] = useState(false)
  const [, setUpdatedProfile] = useState<unknown>(null)

  const { profile } = useAuth()

  const { getSetting } = usePublicSystemSettings()
  const getStringSetting = (key: string, fallback = '') => {
    const value = getSetting(key, fallback)
    return typeof value === 'string' ? value : fallback
  }
  const { planInfo } = usePlanInfo()
  const planName = planInfo?.plan_name || null
  const navbarLogo = getStringSetting('navbar_logo')

  const profileDropdownRef = useRef<HTMLDivElement>(null)
  const profileButtonRef = useRef<HTMLButtonElement>(null)
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, right: 0 })
  const search = useSearch()
  const { trialStatus, loading: trialLoading } = useTrial()
  const [isScrolled, setIsScrolled] = useState(false)

  const getDisplayPlan = () => {
    if (planInfo?.subscription?.status === 'active' && planName) {
      return planName
    }
    if (!profile) return FREE_PLAN_LABEL
    if (profile.subscription_status !== 'active') return FREE_PLAN_LABEL
    return profile.subscription_plan ? toTitleCase(profile.subscription_plan) : FREE_PLAN_LABEL
  }

  const calculateDropdownPosition = useCallback(() => {
    if (profileButtonRef.current) {
      const rect = profileButtonRef.current.getBoundingClientRect()
      setDropdownPosition({
        top: rect.bottom + DEFAULT_DROPDOWN_OFFSET,
        right: window.innerWidth - rect.right
      })
    }
  }, [])

  const handleClickOutside = useCallback((event: MouseEvent) => {
    if (
      profileDropdownRef.current &&
      !profileDropdownRef.current.contains(event.target as Node) &&
      profileButtonRef.current &&
      !profileButtonRef.current.contains(event.target as Node)
    ) {
      setShowProfile(false)
    }
  }, [])

  const handleScroll = useCallback(() => {
    const scrollPosition = window.scrollY
    setIsScrolled(scrollPosition > 10)
  }, [])

  useEffect(() => {
    if (showProfile) {
      calculateDropdownPosition()
      document.addEventListener('mousedown', handleClickOutside)
      window.addEventListener('resize', calculateDropdownPosition)
    } else {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('resize', calculateDropdownPosition)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('resize', calculateDropdownPosition)
    }
  }, [showProfile, calculateDropdownPosition, handleClickOutside])

  useEffect(() => {
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [handleScroll])

  const headerClassName = `sticky top-0 z-40 transition-all duration-300 border-b border-slate-700/50 px-4 sm:px-6 py-3 sm:py-4 ${isScrolled
    ? 'bg-slate-900/80 backdrop-blur-lg shadow-lg'
    : 'bg-gradient-to-r from-slate-900/95 to-slate-800/95 backdrop-blur-sm'
    }`

  return (
    <div className={headerClassName}>
      <div className="flex items-center gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(SIDEBAR_TOGGLE_EVENT))}
          className="lg:hidden flex items-center gap-2 flex-shrink-0 p-1 -ml-1 rounded-lg hover:bg-slate-700/50 active:bg-slate-700/70 transition-colors"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5 text-white/70" />
          {navbarLogo ? (
            <Image
              src={navbarLogo}
              alt="Logo"
              width={32}
              height={32}
              className="h-8 w-8 object-contain"
            />
          ) : (
            <div className="h-8 w-8 bg-gradient-to-br from-blue-500 to-blue-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-sm" />
            </div>
          )}
        </button>

        <div className="flex-1 min-w-0 sm:max-w-lg">
          <div className="relative">
            <Search className="absolute left-2 sm:left-3 top-1/2 transform -translate-y-1/2 text-white/40 w-4 h-4 sm:w-5 sm:h-5 pointer-events-none" />
            <input
              type="text"
              placeholder="Cari..."
              value={search.query}
              onChange={(e) => search.setQuery(e.target.value)}
              onFocus={() => search.query.length >= 2 && search.setIsOpen(true)}
              className="w-full bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-xl sm:rounded-2xl pl-8 sm:pl-10 pr-2 sm:pr-4 py-2 sm:py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all duration-300 text-xs sm:text-sm md:text-base"
            />

            <SearchResults
              query={search.query}
              results={search.results}
              loading={search.loading}
              isOpen={search.isOpen}
              onClose={() => search.setIsOpen(false)}
              onClear={search.clearSearch}
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 md:gap-4 sm:ml-auto flex-shrink-0">
          {trialStatus?.isOnTrial && !trialLoading && (
            <div className="flex items-center gap-1 sm:gap-2 bg-gradient-to-r from-blue-500/20 to-purple-500/20 border border-blue-500/30 rounded-lg sm:rounded-xl px-2 sm:px-3 py-1.5 sm:py-2 flex-shrink-0">
              <Clock className="w-3 h-3 sm:w-4 sm:h-4 text-blue-400 animate-pulse" />
              <div className="text-xs sm:text-sm">
                <span className="text-blue-300 font-medium">Trial</span>
                <span className="text-blue-200 ml-1">
                  {trialStatus.daysRemaining > 0
                    ? `${trialStatus.daysRemaining} hari`
                    : 'Berakhir hari ini'
                  }
                </span>
              </div>
            </div>
          )}

          {profile?.subscription_plan === 'free' && (
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="flex items-center gap-1 sm:gap-2 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white px-2 sm:px-3 md:px-4 py-2 rounded-lg sm:rounded-xl transition-all duration-300 shadow-lg hover:shadow-orange-500/25 font-medium text-xs sm:text-sm flex-shrink-0"
            >
              <Crown className="w-3 h-3 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Upgrade Plan</span>
              <span className="sm:hidden">Pro</span>
            </button>
          )}

          <div className="flex-shrink-0">
            <NotificationSystem />
          </div>

          <div className="relative flex-shrink-0">
            <button
              ref={profileButtonRef}
              type="button"
              onClick={() => setShowProfile(!showProfile)}
              className="flex items-center gap-1 sm:gap-2 md:gap-3 bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-lg sm:rounded-xl md:rounded-2xl p-1.5 sm:p-2 text-white hover:bg-slate-600/40 transition-all duration-300 min-w-0 max-w-full"
            >
              {profile?.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt="Profile avatar"
                  width={32}
                  height={32}
                  className="w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 rounded-full object-cover border border-slate-600/50 flex-shrink-0"
                />
              ) : (
                <div className="w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-white font-bold text-[10px] sm:text-xs md:text-sm">{getInitials(profile?.full_name, profile?.email)}</span>
                </div>
              )}
              <div className="hidden sm:block text-left min-w-0 flex-1">
                <div className="text-xs sm:text-sm font-semibold truncate max-w-[120px] md:max-w-[150px]">{profile?.full_name || profile?.email || 'User'}</div>
                <div className="text-[10px] sm:text-xs text-white/60 truncate">{getDisplayPlan()}</div>
              </div>
              <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 text-white/60 flex-shrink-0" />
            </button>
          </div>

          {showProfile && (
            <DropdownPortal>
              <div
                ref={profileDropdownRef}
                className="fixed w-56 sm:w-64 bg-slate-800/95 backdrop-blur-md border border-slate-600/50 rounded-2xl p-3 sm:p-4 max-w-[calc(100vw-2rem)] sm:max-w-none shadow-2xl"
                style={{
                  top: `${dropdownPosition.top}px`,
                  right: `${dropdownPosition.right}px`,
                  zIndex: 999999
                }}
              >
                <div className="text-center mb-3 sm:mb-4">
                  {profile?.avatar_url ? (
                    <Image
                      src={profile.avatar_url}
                      alt="Profile avatar"
                      width={64}
                      height={64}
                      className="w-12 h-12 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-slate-600/50 mx-auto mb-2 sm:mb-3"
                    />
                  ) : (
                    <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center mx-auto mb-2 sm:mb-3">
                      <span className="text-white font-bold text-sm sm:text-lg">{getInitials(profile?.full_name, profile?.email)}</span>
                    </div>
                  )}
                  <h3 className="text-white font-semibold text-sm sm:text-base truncate">{profile?.full_name || profile?.email || 'User'}</h3>
                  <p className="text-white/60 text-xs sm:text-sm truncate">{profile?.email || ''}</p>
                  <div className="inline-flex items-center gap-1 sm:gap-2 bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/30 rounded-full px-2 sm:px-3 py-1 mt-2">
                    <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-purple-400 rounded-full"></span>
                    <span className="text-purple-300 text-xs font-medium">{getDisplayPlan()}</span>
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/10 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileSettings(true)
                      setShowProfile(false)
                    }}
                    className="w-full flex items-center gap-3 text-white/70 hover:text-white transition-colors p-2 rounded-xl hover:bg-white/10"
                  >
                    <User className="w-4 h-4" />
                    <span className="text-sm">Profile Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowUpgradeModal(true)
                      setShowProfile(false)
                    }}
                    className="w-full flex items-center gap-3 text-orange-400 hover:text-orange-300 transition-colors p-2 rounded-xl hover:bg-orange-500/10"
                  >
                    <Crown className="w-4 h-4" />
                    <span className="text-sm">Upgrade Plan</span>
                  </button>

                  <div className="border-t border-white/10 pt-2 mt-2">
                    <button
                      type="button"
                      onClick={() => performLogout('/auth/login')}
                      className="w-full flex items-center gap-3 text-red-400 hover:text-red-300 transition-colors p-2 rounded-xl hover:bg-red-500/10"
                    >
                      <span className="text-sm"> Logout</span>
                    </button>
                  </div>
                </div>
              </div>
            </DropdownPortal>
          )}
        </div>
      </div>
      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
      />

      <ProfileSettingsModal
        isOpen={showProfileSettings}
        onClose={() => setShowProfileSettings(false)}
        profile={profile}
        onProfileUpdate={(updatedProfile) => {
          setUpdatedProfile(updatedProfile)
        }}
      />
    </div>
  )
}
