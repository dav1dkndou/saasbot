'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
    Activity,
    BarChart3,
    Bot,
    CheckCircle,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    CreditCard,
    DollarSign,
    Home,
    LogOut,
    Menu,
    Package,
    Settings,
    Shield,
    User,
    Users,
    Wallet,
    X,
} from 'lucide-react'
import { useSidebar } from '@/contexts/SidebarContext'
import { usePublicSystemSettings } from '@/features/system-setting'
import { logout } from '@/features/super-admin/api/auth'
import { withAppBasePath } from '@/lib/url-utils'

const LOGIN_PATH = '/auth/login'
const DASHBOARD_SELECTION_PATH = '/dashboard-selection'

type NavigationSubItem = {
    label: string
    href: string
    icon: LucideIcon
    description?: string
}

type NavigationItem = {
    icon: LucideIcon
    label: string
    href: string
    key?: string
    submenu?: NavigationSubItem[]
}

const MENU_ITEMS: NavigationItem[] = [
    { icon: Home, label: 'Overview', href: '/super-admin' },
    { icon: BarChart3, label: 'Subscriptions', href: '/super-admin/subscriptions' },
    { icon: Users, label: 'Users', href: '/super-admin/users' },
    { icon: Bot, label: 'Bots', href: '/super-admin/bots' },
    {
        icon: CreditCard,
        label: 'Payments & Finance',
        key: 'payments',
        href: '/super-admin/transactions',
        submenu: [
            {
                label: 'All Transactions',
                href: '/super-admin/transactions',
                icon: DollarSign,
                description: 'View all payment transactions',
            },
            {
                label: 'Force Complete Payment',
                href: '/super-admin/payments/force-complete',
                icon: CheckCircle,
                description: 'Manually complete stuck payments',
            },
            {
                label: 'Withdrawal Requests',
                href: '/super-admin/withdrawals',
                icon: Wallet,
                description: 'Manage user withdrawal requests',
            },
        ],
    },
    { icon: Package, label: 'Products', href: '/super-admin/products' },
    { icon: Activity, label: 'Activity Logs', href: '/super-admin/activity-logs' },
    { icon: Settings, label: 'Settings', href: '/super-admin/settings' },
]

function isMenuActive(pathname: string, href: string): boolean {
    return pathname === href || (href !== '/super-admin' && pathname.startsWith(href))
}

export function SuperAdminSidebar() {
    const [isOpen, setIsOpen] = useState(false)
    const [expandedMenus, setExpandedMenus] = useState<string[]>([])
    const { isSuperAdminCollapsed: isCollapsed, toggleSuperAdminSidebar: toggleCollapse } = useSidebar()
    const pathname = usePathname()
    const router = useRouter()
    const { getSetting } = usePublicSystemSettings()
    const sidebarLogo = getSetting<string>('sidebar_logo', '')
    const hasSidebarLogo = sidebarLogo.trim().length > 0
    const siteName = getSetting('site_name', 'Super Admin')

    const handleLogout = async () => {
        const loginPath = withAppBasePath(LOGIN_PATH)

        try {
            await logout()

            const { createClientComponentClient } = await import('@supabase/auth-helpers-nextjs')
            const supabase = createClientComponentClient()
            await supabase.auth.signOut()

            if (typeof window !== 'undefined') {
                localStorage.removeItem('dashboard-preference')
            }

            window.location.href = loginPath
        } catch (error) {
            console.error('Logout error:', error)
            window.location.href = loginPath
        }
    }

    const goToDashboardSelection = () => {
        router.push(DASHBOARD_SELECTION_PATH)
    }

    const handleMobileDashboardSwitch = () => {
        setIsOpen(false)
        goToDashboardSelection()
    }

    const toggleMenu = (menuKey?: string) => {
        if (!menuKey) {
            return
        }

        setExpandedMenus(prev =>
            prev.includes(menuKey)
                ? prev.filter(key => key !== menuKey)
                : [...prev, menuKey]
        )
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(prev => !prev)}
                className="lg:hidden fixed top-3 left-3 z-[99999] bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-2.5 text-white hover:bg-slate-600/40 transition-all duration-300 shadow-lg"
            >
                {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div
                className={`hidden lg:fixed lg:inset-y-0 lg:z-[99999] lg:flex lg:flex-col bg-gradient-to-b from-slate-900 to-slate-800 border-r border-slate-700/50 transition-all duration-300 ease-in-out ${isCollapsed ? 'lg:w-20' : 'lg:w-72'}`}
            >
                <div className="flex h-16 shrink-0 items-center px-6 relative">
                    {hasSidebarLogo ? (
                        <Image
                            src={sidebarLogo}
                            alt="Logo"
                            width={128}
                            height={32}
                            unoptimized
                            className="h-8 w-auto flex-shrink-0 object-contain"
                            onError={event => {
                                event.currentTarget.style.display = 'none'
                                event.currentTarget.nextElementSibling?.classList.remove('hidden')
                            }}
                        />
                    ) : null}
                    <Shield className={`h-8 w-8 text-blue-400 flex-shrink-0 ${hasSidebarLogo ? 'hidden' : ''}`} />
                    {!isCollapsed && (
                        <span className="ml-3 text-xl font-bold bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent transition-opacity duration-300">
                            {siteName}
                        </span>
                    )}

                    <button
                        type="button"
                        onClick={toggleCollapse}
                        className="hidden lg:flex absolute -right-3 top-1/2 transform -translate-y-1/2 w-6 h-6 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-full items-center justify-center text-white/70 hover:text-white transition-all duration-200 shadow-lg"
                        aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
                    </button>
                </div>

                {!isCollapsed && (
                    <p className="text-white/60 text-sm px-6 mb-6 transition-opacity duration-300">Platform Control</p>
                )}

                <nav className={`px-4 space-y-1 flex-1 ${isCollapsed ? 'px-2' : ''}`}>
                    {MENU_ITEMS.map(item => {
                        const Icon = item.icon
                        const hasSubmenu = Boolean(item.submenu && item.submenu.length > 0)
                        const isExpanded = item.key ? expandedMenus.includes(item.key) : false
                        const isActive = isMenuActive(pathname, item.href)

                        if (hasSubmenu && !isCollapsed) {
                            return (
                                <div key={item.key ?? item.href} className="space-y-1">
                                    <div
                                        onClick={() => toggleMenu(item.key)}
                                        className={`group flex items-center rounded-xl p-2.5 text-sm font-medium transition-all duration-200 gap-3 cursor-pointer ${isActive
                                            ? 'bg-gradient-to-r from-blue-500/30 to-blue-600/20 text-white shadow-lg border border-blue-500/30'
                                            : 'text-white/70 hover:bg-slate-700/40 hover:text-white'
                                            }`}
                                    >
                                        <div className="p-2 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 shadow-md flex-shrink-0">
                                            <Icon className="w-4 h-4 text-white" />
                                        </div>
                                        <span className="transition-opacity duration-300 flex-1">{item.label}</span>
                                        <div className="transition-transform duration-200">
                                            {isExpanded ? (
                                                <ChevronUp className="w-4 h-4 text-white/60" />
                                            ) : (
                                                <ChevronDown className="w-4 h-4 text-white/60" />
                                            )}
                                        </div>
                                    </div>

                                    <div
                                        className={`overflow-hidden transition-all duration-300 ${isExpanded ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'}`}
                                    >
                                        <div className="ml-6 space-y-1 pt-1">
                                            {item.submenu?.map(sub => {
                                                const SubIcon = sub.icon
                                                const isSubActive = pathname === sub.href

                                                return (
                                                    <Link key={sub.href} href={sub.href}>
                                                        <div
                                                            className={`group flex items-start rounded-lg p-3 text-xs font-medium transition-all duration-200 gap-3 ${isSubActive
                                                                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                                                : 'text-white/60 hover:bg-slate-700/30 hover:text-white/80'
                                                                }`}
                                                        >
                                                            <SubIcon className="w-4 h-4 mt-0.5 flex-shrink-0" />
                                                            <div className="flex-1">
                                                                <div className="font-medium">{sub.label}</div>
                                                                {sub.description && (
                                                                    <div className="text-xs text-white/40 mt-0.5">{sub.description}</div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </Link>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )
                        }

                        return (
                            <Link key={item.key ?? item.href} href={item.href}>
                                <div
                                    className={`group flex items-center rounded-xl p-2.5 text-sm font-medium transition-all duration-200 relative ${isCollapsed ? 'justify-center' : 'gap-3'} ${isActive
                                        ? 'bg-gradient-to-r from-blue-500/30 to-blue-600/20 text-white shadow-lg border border-blue-500/30'
                                        : 'text-white/70 hover:bg-slate-700/40 hover:text-white'
                                        }`}
                                    title={isCollapsed ? item.label : undefined}
                                >
                                    <div className="p-2 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 shadow-md flex-shrink-0">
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
                </nav>

                <div className={`p-4 border-t border-slate-700/50 mt-auto ${isCollapsed ? 'p-2' : ''}`}>
                    <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/30 rounded-2xl p-4">
                        {isCollapsed ? (
                            <div className="flex flex-col items-center gap-2">
                                <button
                                    type="button"
                                    onClick={goToDashboardSelection}
                                    className="w-full flex items-center justify-center p-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl transition-all duration-300 group relative"
                                    title="Switch to User"
                                >
                                    <User className="w-4 h-4" />
                                    <div className="absolute left-full ml-2 px-2 py-1 bg-slate-800 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-slate-600">
                                        Switch to User
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="w-full flex items-center justify-center p-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl transition-all duration-300 group relative"
                                    title="Logout"
                                >
                                    <LogOut className="w-4 h-4" />
                                    <div className="absolute left-full ml-2 px-2 py-1 bg-slate-800 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-slate-600">
                                        Logout
                                    </div>
                                </button>
                            </div>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={goToDashboardSelection}
                                    className="w-full flex items-center gap-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl p-3 transition-all duration-300 text-sm mb-2"
                                >
                                    <User className="w-4 h-4" />
                                    <span>Switch to User</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={handleLogout}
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
                <div
                    className="lg:hidden fixed inset-0 z-[99998] bg-black/50 backdrop-blur-sm"
                    onClick={() => setIsOpen(false)}
                >
                    <div
                        className="fixed inset-y-0 left-0 z-[99999] w-64 sm:w-72 bg-gradient-to-b from-slate-900 to-slate-800 border-r border-slate-700/50 shadow-2xl"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="flex h-14 sm:h-16 shrink-0 items-center px-4 sm:px-6">
                            <Shield className="h-6 w-6 sm:h-8 sm:w-8 text-blue-400" />
                            <span className="ml-2 sm:ml-3 text-lg sm:text-xl font-bold bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
                                Super Admin
                            </span>
                        </div>
                        <p className="text-white/60 text-xs sm:text-sm px-4 sm:px-6 mb-4 sm:mb-6">Platform Control</p>

                        <nav className="px-4 space-y-1 flex-1">
                            {MENU_ITEMS.map(item => {
                                const Icon = item.icon
                                const hasSubmenu = Boolean(item.submenu && item.submenu.length > 0)
                                const isExpanded = item.key ? expandedMenus.includes(item.key) : false
                                const isActive = isMenuActive(pathname, item.href)

                                if (hasSubmenu) {
                                    return (
                                        <div key={item.key ?? item.href} className="space-y-1">
                                            <div
                                                onClick={() => toggleMenu(item.key)}
                                                className={`group flex items-center gap-3 rounded-xl p-2.5 text-sm font-medium transition-all duration-200 cursor-pointer ${isActive
                                                    ? 'bg-gradient-to-r from-blue-500/30 to-blue-600/20 text-white shadow-lg border border-blue-500/30'
                                                    : 'text-white/70 hover:bg-slate-700/40 hover:text-white'
                                                    }`}
                                            >
                                                <div className="p-2 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 shadow-md">
                                                    <Icon className="w-4 h-4 text-white" />
                                                </div>
                                                <span className="flex-1">{item.label}</span>
                                                <div className="transition-transform duration-200">
                                                    {isExpanded ? (
                                                        <ChevronUp className="w-4 h-4 text-white/60" />
                                                    ) : (
                                                        <ChevronDown className="w-4 h-4 text-white/60" />
                                                    )}
                                                </div>
                                            </div>

                                            <div
                                                className={`overflow-hidden transition-all duration-300 ${isExpanded ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'}`}
                                            >
                                                <div className="ml-6 space-y-1 pt-1">
                                                    {item.submenu?.map(sub => {
                                                        const SubIcon = sub.icon
                                                        const isSubActive = pathname === sub.href

                                                        return (
                                                            <Link key={sub.href} href={sub.href} onClick={() => setIsOpen(false)}>
                                                                <div
                                                                    className={`group flex items-start rounded-lg p-3 text-xs font-medium transition-all duration-200 gap-3 ${isSubActive
                                                                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                                                        : 'text-white/60 hover:bg-slate-700/30 hover:text-white/80'
                                                                        }`}
                                                                >
                                                                    <SubIcon className="w-4 h-4 mt-0.5 flex-shrink-0" />
                                                                    <div className="flex-1">
                                                                        <div className="font-medium">{sub.label}</div>
                                                                        {sub.description && (
                                                                            <div className="text-xs text-white/40 mt-0.5">{sub.description}</div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </Link>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        </div>
                                    )
                                }

                                return (
                                    <Link key={item.key ?? item.href} href={item.href} onClick={() => setIsOpen(false)}>
                                        <div
                                            className={`group flex items-center gap-3 rounded-xl p-2.5 text-sm font-medium transition-all duration-200 ${isActive
                                                ? 'bg-gradient-to-r from-blue-500/30 to-blue-600/20 text-white shadow-lg border border-blue-500/30'
                                                : 'text-white/70 hover:bg-slate-700/40 hover:text-white'
                                                }`}
                                        >
                                            <div className="p-2 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 shadow-md">
                                                <Icon className="w-4 h-4 text-white" />
                                            </div>
                                            <span>{item.label}</span>
                                        </div>
                                    </Link>
                                )
                            })}
                        </nav>

                        <div className="p-4 border-t border-slate-700/50 mt-auto">
                            <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/30 rounded-2xl p-4">
                                <button
                                    type="button"
                                    onClick={handleMobileDashboardSwitch}
                                    className="w-full flex items-center gap-2 text-white/70 hover:text-white hover:bg-slate-700/50 rounded-xl p-3 transition-all duration-300 text-sm mb-2"
                                >
                                    <User className="w-4 h-4" />
                                    <span>Switch to User</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={handleLogout}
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
        </>
    )
}
