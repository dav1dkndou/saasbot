'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import {
  Bot,
  BarChart3,
  ShoppingCart,
  Users,
  CreditCard,
  Home,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Wallet,
  Shield,
  Radio,
  MoreHorizontal,
  History as HistoryIcon,
  Layers,
  Boxes
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useSidebar } from '@/contexts/SidebarContext'
import { usePlanInfo } from '@/contexts/plan-info'
import { usePublicSystemSettings } from '@/features/system-setting'
import { performLogout, performLogoutWithConfirmation } from '@/lib/auth-logout'
import { useAuth } from '@/contexts/auth'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { Database } from '@/lib/supabase'

interface DashboardSidebarProps {
  isOnboarding?: boolean
}

type NavItem = {
  icon: LucideIcon
  label: string
  href: string
  color: string
}

type MenuSection = {
  title: string | null
  items: NavItem[]
}

const LOGIN_ROUTE = '/auth/login'
const DASHBOARD_SELECTION_ROUTE = '/dashboard-selection'
const SUPER_ADMINS_TABLE = 'super_admins'
const ACTIVE_STATUS = 'active'
const SIDEBAR_TOGGLE_EVENT = 'toggle-dashboard-sidebar'

const getInitials = (name?: string | null, email?: string) => {
  const source = name?.trim() || email || ''
  if (!source) return 'U'

  const parts = source.trim().split(' ').filter(Boolean)
  if (parts.length >= 2 && parts[0]?.[0] && parts[parts.length - 1]?.[0]) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }

  return source[0]?.toUpperCase() || 'U'
}

const isPathActive = (pathname: string, href: string) => {
  return pathname === href || (href !== '/dashboard' && pathname.startsWith(href))
}

export function DashboardSidebar({ isOnboarding = false }: DashboardSidebarProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  const [isMoreOpen, setIsMoreOpen] = useState(false)

  const { isDashboardCollapsed: isCollapsed, toggleDashboardSidebar: toggleCollapse } = useSidebar()
  const pathname = usePathname()
  const router = useRouter()
  const { getSetting } = usePublicSystemSettings()
  const getStringSetting = (key: string, fallback = '') => {
    const value = getSetting(key, fallback)
    return typeof value === 'string' ? value : fallback
  }
  const { planInfo } = usePlanInfo()
  const { profile, user } = useAuth()

  const supabase = createClientComponentClient<Database>()
  const sidebarLogo = getStringSetting('sidebar_logo') || getStringSetting('navbar_logo')
  const siteName = getStringSetting('site_name', 'RuncubesApps')

  const planName = planInfo?.plan_name || profile?.subscription_plan || 'Free'

  const bottomNavItems = [
    { icon: Home, label: 'Home', href: '/dashboard' },
    { icon: ShoppingCart, label: 'Products', href: '/dashboard/products' },
    { icon: Boxes, label: 'Stock', href: '/dashboard/stock' },
    { icon: CreditCard, label: 'Orders', href: '/dashboard/transactions' },
  ]

  const moreMenuItems = [
    { icon: Bot, label: 'Bot Settings', href: '/dashboard/bots' },
    { icon: Layers, label: 'Variants Products', href: '/dashboard/variants' },
    { icon: Wallet, label: 'Withdrawals', href: '/dashboard/withdrawals' },
    { icon: Users, label: 'Customers', href: '/dashboard/customers' },
    { icon: Radio, label: 'Broadcast', href: '/dashboard/broadcast' },
    { icon: BarChart3, label: 'Analytics', href: '/dashboard/analytics' },
    { icon: HistoryIcon, label: 'Subscription', href: '/dashboard/subscription/history' },
    ...(isSuperAdmin ? [{ icon: Shield, label: 'Admin Panel', href: DASHBOARD_SELECTION_ROUTE }] : []),
  ]

  useEffect(() => {
    const handleToggleSidebar = () => setIsOpen(prev => !prev)
    window.addEventListener(SIDEBAR_TOGGLE_EVENT, handleToggleSidebar)
    return () => window.removeEventListener(SIDEBAR_TOGGLE_EVENT, handleToggleSidebar)
  }, [])

  useEffect(() => {
    if (!user?.id) return

    const checkSuperAdmin = async () => {
      const { data: superAdmin } = await supabase
        .from(SUPER_ADMINS_TABLE)
        .select('id,status')
        .eq('user_id', user.id)
        .eq('status', ACTIVE_STATUS)
        .maybeSingle()

      setIsSuperAdmin(!!superAdmin)
    }

    checkSuperAdmin()
  }, [user?.id, supabase])

  const menuSections: MenuSection[] = [
    {
      title: null,
      items: [
        {
          icon: Home,
          label: 'Overview',
          href: '/dashboard',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        }
      ]
    },
    {
      title: 'Toko',
      items: [
        {
          icon: Bot,
          label: 'Bot Settings',
          href: '/dashboard/bots',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        },
        {
          icon: ShoppingCart,
          label: 'Products',
          href: '/dashboard/products',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        },
        {
          icon: Layers,
          label: 'Variants Products',
          href: '/dashboard/variants',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        },
        {
          icon: Boxes,
          label: 'Kelola Stok',
          href: '/dashboard/stock',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        }
      ]
    },
    {
      title: 'Transaksi',
      items: [
        {
          icon: CreditCard,
          label: 'Orders',
          href: '/dashboard/transactions',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        },
        {
          icon: Wallet,
          label: 'Withdrawals',
          href: '/dashboard/withdrawals',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        }
      ]
    },
    {
      title: 'Marketing',
      items: [
        {
          icon: Users,
          label: 'Customers',
          href: '/dashboard/customers',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        },
        {
          icon: Radio,
          label: 'Broadcast',
          href: '/dashboard/broadcast',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        },
        {
          icon: BarChart3,
          label: 'Analytics',
          href: '/dashboard/analytics',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        }
      ]
    },
    {
      title: 'Akun',
      items: [
        {
          icon: HistoryIcon,
          label: 'Subscription',
          href: '/dashboard/subscription/history',
          color: 'bg-gradient-to-br from-blue-500 to-blue-600'
        }
      ]
    }
  ]

  const isOnMorePage = moreMenuItems.some(item => pathname === item.href || pathname.startsWith(`${item.href}/`))
  const isMoreActive = isMoreOpen || isOnMorePage

  return (
    <>
      <div className={`hidden lg:fixed lg:inset-y-0 lg:z-[99999] lg:flex lg:flex-col bg-gradient-to-b from-slate-900 to-slate-800 border-r border-slate-700/50 transition-all duration-300 ease-in-out ${isCollapsed ? 'lg:w-20' : 'lg:w-72'
        }`}>
        <div className="flex h-16 shrink-0 items-center px-6 relative">
          {sidebarLogo ? (
            <Image
              src={sidebarLogo}
              alt="Logo"
              width={32}
              height={32}
              className="h-8 w-8 flex-shrink-0 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none'
                e.currentTarget.nextElementSibling?.classList.remove('hidden')
              }}
            />
          ) : null}
          <Bot className={`h-8 w-8 text-blue-400 flex-shrink-0 ${sidebarLogo ? 'hidden' : ''}`} />
          {!isCollapsed && (
            <span className="ml-3 text-xl font-bold bg-gradient-to-r from-blue-500 to-blue-500 bg-clip-text text-transparent transition-opacity duration-300">
              {siteName}
            </span>
          )}

          <button
            onClick={toggleCollapse}
            className="hidden lg:flex absolute -right-3 top-1/2 transform -translate-y-1/2 w-6 h-6 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-full items-center justify-center text-white/70 hover:text-white transition-all duration-200 shadow-lg"
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? (
              <ChevronRight className="w-3 h-3" />
            ) : (
              <ChevronLeft className="w-3 h-3" />
            )}
          </button>
        </div>

        {!isCollapsed && (
          <p className="text-white/60 text-sm px-6 mb-6 transition-opacity duration-300">Dashboard</p>
        )}

        <nav className={`px-4 flex-1 ${isCollapsed ? 'px-2 overflow-visible' : 'overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent hover:scrollbar-thumb-slate-600'}`}
          style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgb(51 65 85) transparent' }}>
          {menuSections.map((section, sectionIndex) => (
            <div key={sectionIndex} className={section.title ? 'mb-4' : 'mb-2'}>
              {section.title && !isCollapsed && (
                <p className="text-white/40 text-xs font-semibold uppercase tracking-wider px-2 mb-2">
                  {section.title}
                </p>
              )}
              {section.title && isCollapsed && sectionIndex > 0 && (
                <div className="border-t border-slate-700/50 my-2" />
              )}
              <div className="space-y-1">
                {section.items.map((item, index) => {
                  const Icon = item.icon as LucideIcon
                  const isActive = isPathActive(pathname, item.href)

                  return (
                    <Link key={index} href={item.href}>
                      <div
                        className={`group flex items-center rounded-xl p-2.5 text-sm font-medium transition-all duration-200 relative ${isCollapsed ? 'justify-center' : 'gap-3'
                          } ${isActive
                            ? 'bg-gradient-to-r from-blue-500/30 to-blue-600/20 text-white shadow-lg border border-blue-500/30'
                            : 'text-white/70 hover:bg-slate-700/40 hover:text-white'
                          }`}
                        title={isCollapsed ? item.label : undefined}
                      >
                        <div className={`p-2 rounded-lg ${item.color} shadow-md flex-shrink-0`}>
                          <Icon className="w-4 h-4 text-white" />
                        </div>
                        {!isCollapsed && (
                          <span className="transition-opacity duration-300">{item.label}</span>
                        )}

                        {isCollapsed && (
                          <div className="absolute left-full ml-2 px-2 py-1 bg-slate-800 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-slate-600">
                            {item.label}
                          </div>
                        )}
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`border-t border-slate-700/50 mt-auto ${isCollapsed ? 'p-2' : 'p-4'}`}>
          <div className={`bg-slate-800/60 backdrop-blur-sm border border-slate-700/30 rounded-2xl ${isCollapsed ? 'p-2' : 'p-4'}`}>
            {isCollapsed ? (
              <div className="flex flex-col items-center gap-3">
                {profile?.avatar_url ? (
                  <Image
                    width={40}
                    height={40}
                    src={profile.avatar_url}
                    alt="Profile"
                    className="w-10 h-10 rounded-full object-cover border border-slate-600/50"
                  />
                ) : (
                  <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
                    <span className="text-white font-bold text-sm">{getInitials(profile?.full_name, profile?.email)}</span>
                  </div>
                )}

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => router.push(DASHBOARD_SELECTION_ROUTE)}
                    className="w-10 h-10 flex items-center justify-center bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 rounded-full transition-all duration-300 group relative shadow-md"
                    title="Switch to Admin"
                  >
                    <Shield className="w-5 h-5 text-white" />
                    <div className="absolute left-full ml-2 px-2 py-1 bg-slate-800 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-slate-600">
                      Switch to Admin
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => performLogout(LOGIN_ROUTE)}
                  className="w-10 h-10 flex items-center justify-center bg-gradient-to-br from-red-500 to-red-600 hover:from-red-400 hover:to-red-500 rounded-full transition-all duration-300 group relative shadow-md"
                  title="Logout"
                >
                  <LogOut className="w-5 h-5 text-white" />
                  <div className="absolute left-full ml-2 px-2 py-1 bg-slate-800 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-slate-600">
                    Logout
                  </div>
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 mb-4">
                  {profile?.avatar_url ? (
                    <Image
                      width={40}
                      height={40}
                      src={profile.avatar_url}
                      alt="Profile"
                      className="w-10 h-10 rounded-full object-cover border border-slate-600/50"
                    />
                  ) : (
                    <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
                      <span className="text-white font-bold text-sm">{getInitials(profile?.full_name, profile?.email)}</span>
                    </div>
                  )}
                  <div>
                    <div className="text-white font-semibold text-sm">{profile?.full_name || profile?.email || 'User'}</div>
                    <div className="text-white/60 text-xs">{profile?.email || '-'}</div>
                    {planName && (
                      <div className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-500/20 to-blue-500/20 border border-blue-500/30 rounded-full px-2.5 py-0.5 mt-1">
                        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full"></span>
                        <span className="text-blue-400 text-[10px] font-medium tracking-wide">
                          {planName}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => router.push(DASHBOARD_SELECTION_ROUTE)}
                    className="w-full flex items-center gap-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl p-3 transition-all duration-300 text-sm mb-2"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Switch to Admin</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => performLogout(LOGIN_ROUTE)}
                  className="w-full flex items-center gap-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl p-3 transition-all duration-300 text-sm"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-[99998] bg-black/50 backdrop-blur-sm" onClick={() => setIsOpen(false)}>
          <div className="fixed inset-y-0 left-0 z-[99999] w-64 sm:w-72 bg-gradient-to-b from-slate-900 to-slate-800 border-r border-slate-700/50 shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex h-14 sm:h-16 shrink-0 items-center px-4 sm:px-6">
              {sidebarLogo ? (
                <Image
                  src={sidebarLogo}
                  alt="Logo"
                  width={32}
                  height={32}
                  className="h-6 w-6 sm:h-8 sm:w-8 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                    e.currentTarget.nextElementSibling?.classList.remove('hidden')
                  }}
                />
              ) : null}
              <Bot className={`h-6 w-6 sm:h-8 sm:w-8 text-blue-400 ${sidebarLogo ? 'hidden' : ''}`} />
              <span className="ml-2 sm:ml-3 text-lg sm:text-xl font-bold bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
                {siteName}
              </span>
            </div>
            <p className="text-white/60 text-xs px-4 sm:px-6 mb-2">Dashboard</p>

            <nav className="px-4 sm:px-6 flex-1 overflow-y-auto">
              {menuSections.map((section, sectionIndex) => (
                <div key={sectionIndex} className={section.title ? 'mb-3' : 'mb-1'}>
                  {section.title && (
                    <p className="text-white/40 text-xs font-semibold uppercase tracking-wider px-2 mb-1">
                      {section.title}
                    </p>
                  )}
                  <div className="space-y-1">
                    {section.items.map((item, index) => {
                      const Icon = item.icon
                      const isActive = isPathActive(pathname, item.href)

                      if (isOnboarding && item.href !== '/dashboard') {
                        return (
                          <div key={index} className="group flex items-center rounded-lg p-2 text-sm font-medium transition-all duration-200 relative text-white/30 cursor-not-allowed">
                            <div className="p-2 rounded-lg bg-slate-700 shadow-md mr-2">
                              <Icon className="w-4 h-4 text-white/30" />
                            </div>
                            <span className="transition-opacity duration-300">{item.label}</span>
                          </div>
                        )
                      }

                      return (
                        <Link key={index} href={item.href} onClick={() => setIsOpen(false)}>
                          <div className={`group flex items-center rounded-lg p-2 text-sm font-medium transition-all duration-200 hover:bg-slate-700/30 relative ${isActive ? 'bg-gradient-to-r from-blue-500/30 to-blue-600/20 text-white shadow-lg border border-blue-500/30' : 'text-white/70 hover:text-white'}`}>
                            <div className={`p-2 rounded-lg ${item.color} shadow-md mr-2`}>
                              <Icon className="w-4 h-4 text-white" />
                            </div>
                            <span className="transition-opacity duration-300">{item.label}</span>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <div className="p-4 border-t border-slate-700/50 mt-auto">
              <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/30 rounded-2xl p-4">
                <div className="flex items-center gap-3 mb-4">
                  {profile?.avatar_url ? (
                    <Image
                      width={40}
                      height={40}
                      src={profile.avatar_url}
                      alt="Profile"
                      className="w-10 h-10 rounded-full object-cover border border-slate-600/50"
                    />
                  ) : (
                    <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
                      <span className="text-white font-bold text-sm">{getInitials(profile?.full_name, profile?.email)}</span>
                    </div>
                  )}
                  <div>
                    <div className="text-white font-semibold text-sm">{profile?.full_name || profile?.email || 'User'}</div>
                    <div className="text-white/60 text-xs">{profile?.email || '-'}</div>
                    {planName && (
                      <div className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-500/20 to-blue-500/20 border border-blue-500/30 rounded-full px-2.5 py-0.5 mt-1">
                        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full"></span>
                        <span className="text-blue-400 text-[10px] font-medium tracking-wide">
                          {planName}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => { setIsOpen(false); router.push(DASHBOARD_SELECTION_ROUTE); }}
                    className="w-full flex items-center gap-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl p-3 transition-all duration-300 text-sm mb-2"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Switch to Admin</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => performLogoutWithConfirmation(LOGIN_ROUTE)}
                  className="w-full flex items-center gap-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl p-3 transition-all duration-300 text-sm"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-lg border-t border-slate-700/50">
        {isMoreOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-[39]"
            onClick={() => setIsMoreOpen(false)}
          />
        )}

        {isMoreOpen && (
          <div className="absolute bottom-full left-0 right-0 bg-slate-900 border-t border-slate-700/50 p-4 shadow-2xl">
            <div className="grid grid-cols-3 gap-3">
              {moreMenuItems.map((item, index) => {
                const Icon = item.icon
                const isActive = pathname === item.href || pathname.startsWith(item.href)
                return (
                  <Link
                    key={index}
                    href={item.href}
                    onClick={() => setIsMoreOpen(false)}
                    className={`flex flex-col items-center gap-1 p-3 rounded-xl transition-all ${isActive ? 'bg-blue-500/20 text-blue-400' : 'text-white/60 hover:bg-slate-800'
                      }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-medium">{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-around h-16 px-2">
          {bottomNavItems.map((item, index) => {
            const Icon = item.icon
            const isActive = isPathActive(pathname, item.href)
            return (
              <Link
                key={index}
                href={item.href}
                className={`flex flex-col items-center gap-1 py-2 px-3 rounded-xl transition-all ${isActive ? 'text-blue-400' : 'text-white/60'
                  }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'text-blue-400' : ''}`} />
                <span className="text-[10px] font-medium">{item.label}</span>
              </Link>
            )
          })}
          <button
            onClick={() => setIsMoreOpen(!isMoreOpen)}
            className={`flex flex-col items-center gap-1 py-2 px-3 rounded-xl transition-all ${isMoreActive ? 'text-blue-400' : 'text-white/60'}`}
          >
            <MoreHorizontal className={`w-5 h-5 ${isMoreActive ? 'text-blue-400' : ''}`} />
            <span className="text-[10px] font-medium">More</span>
          </button>
        </div>
      </div>
    </>
  )
}
