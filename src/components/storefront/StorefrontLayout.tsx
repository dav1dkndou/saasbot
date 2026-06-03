'use client'

import { ReactNode, useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Home,
  Package,
  ShoppingBag,
  ShoppingCart,
  User,
  LogOut,
  Menu,
  Store,
  ExternalLink,
  MessageCircle,
  AlertTriangle
} from 'lucide-react'
import { useCart } from '@/contexts/cart'
import { useSessionActivity } from '@/hooks/useSessionActivity'
import Image from 'next/image'

const CACHE_TTL_MS = 5 * 60 * 1000

type CacheEntry<T> = {
  data: T
  timestamp: number
}

const storefrontCache = new Map<string, CacheEntry<unknown>>()

function getCachedValue<T>(key: string, ttlMs: number): T | null {
  const now = Date.now()
  const inMemory = storefrontCache.get(key) as CacheEntry<T> | undefined

  if (inMemory && now - inMemory.timestamp < ttlMs) {
    return inMemory.data
  }

  if (typeof window === 'undefined') {
    return null
  }

  const rawValue = sessionStorage.getItem(key)
  if (!rawValue) {
    return null
  }

  try {
    const parsed = JSON.parse(rawValue) as CacheEntry<T>
    if (now - parsed.timestamp >= ttlMs) {
      storefrontCache.delete(key)
      sessionStorage.removeItem(key)
      return null
    }

    storefrontCache.set(key, parsed as CacheEntry<unknown>)
    return parsed.data
  } catch {
    storefrontCache.delete(key)
    sessionStorage.removeItem(key)
    return null
  }
}

function setCachedValue<T>(key: string, data: T) {
  const payload: CacheEntry<T> = {
    data,
    timestamp: Date.now()
  }

  storefrontCache.set(key, payload as CacheEntry<unknown>)

  if (typeof window !== 'undefined') {
    sessionStorage.setItem(key, JSON.stringify(payload))
  }
}

function clearCachedValue(key: string) {
  storefrontCache.delete(key)
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(key)
  }
}


interface StorefrontLayoutProps {
  children: ReactNode
  slug: string
  storeName?: string
  storeUsername?: string
  storeLogo?: string
  telegramLink?: string
}

interface CustomerData {
  first_name: string
  telegram_id: number
  balance: number
  total_orders: number
  total_spent: number
  is_admin: boolean
}

interface OwnerContact {
  hasContact: boolean
  ownerName?: string
  telegramId?: number
  telegramUsername?: string
  telegramLink?: string
  botName?: string
  botUsername?: string
  message?: string
}

interface LoginStatusCache {
  isLoggedIn: boolean
  customer: CustomerData | null
}

export default function StorefrontLayout({
  children,
  slug,
  storeName = 'Store',
  storeUsername = '',
  storeLogo,
  telegramLink
}: StorefrontLayoutProps) {
  const pathname = usePathname()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [customer, setCustomer] = useState<CustomerData | null>(null)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [ownerContact, setOwnerContact] = useState<OwnerContact | null>(null)
  const [loadingContact, setLoadingContact] = useState(true)

  const {
    showExpiryWarning,
    dismissWarningAndExtend,
  } = useSessionActivity({
    storeSlug: slug,
    enabled: isLoggedIn,
    onSessionExpired: () => {
      setIsLoggedIn(false)
      setCustomer(null)
    }
  })

  const ownerContactFetchedRef = useRef<string | null>(null)
  const loginStatusFetchedRef = useRef<string | null>(null)

  const ownerContactCacheKey = `storefront_owner_contact_${slug}`
  const loginStatusCacheKey = `storefront_login_status_${slug}`

  const checkLoginStatus = useCallback(async () => {
    try {
      const response = await fetch(`/api/storefront/orders?bot_slug=${slug}`)
      const result = await response.json()

      if (response.ok && !result.requiresAuth) {
        setIsLoggedIn(true)
        setCustomer(result.customer || null)
        setCachedValue<LoginStatusCache>(loginStatusCacheKey, {
          isLoggedIn: true,
          customer: result.customer || null
        })
      } else {
        setIsLoggedIn(false)
        setCustomer(null)
        setCachedValue<LoginStatusCache>(loginStatusCacheKey, {
          isLoggedIn: false,
          customer: null
        })
      }
    } catch (_err) {
      setIsLoggedIn(false)
      setCustomer(null)
    }
  }, [slug, loginStatusCacheKey])

  const fetchOwnerContact = useCallback(async () => {
    try {
      setLoadingContact(true)
      const response = await fetch(`/api/storefront/owner-contact?bot_slug=${slug}`)
      const result = await response.json()

      if (response.ok) {
        setOwnerContact(result)
        setCachedValue<OwnerContact>(ownerContactCacheKey, result)
      } else {
        setOwnerContact(null)
      }
    } catch (err) {
      console.error('Failed to fetch owner contact:', err)
      setOwnerContact(null)
    } finally {
      setLoadingContact(false)
    }
  }, [slug, ownerContactCacheKey])

  useEffect(() => {
    const cachedOwnerContact = getCachedValue<OwnerContact>(ownerContactCacheKey, CACHE_TTL_MS)
    if (cachedOwnerContact) {
      setOwnerContact(cachedOwnerContact)
      setLoadingContact(false)
      ownerContactFetchedRef.current = slug
    } else {
      setLoadingContact(true)
    }

    const cachedLoginStatus = getCachedValue<LoginStatusCache>(loginStatusCacheKey, CACHE_TTL_MS)
    if (cachedLoginStatus) {
      setIsLoggedIn(cachedLoginStatus.isLoggedIn)
      setCustomer(cachedLoginStatus.customer)
      loginStatusFetchedRef.current = slug
    }

    if (!cachedLoginStatus && loginStatusFetchedRef.current !== slug) {
      loginStatusFetchedRef.current = slug
      checkLoginStatus()
    }

    if (!cachedOwnerContact && ownerContactFetchedRef.current !== slug) {
      ownerContactFetchedRef.current = slug
      fetchOwnerContact()
    }
  }, [slug, loginStatusCacheKey, ownerContactCacheKey, checkLoginStatus, fetchOwnerContact])

  const handleLogout = async () => {
    try {
      await fetch('/api/storefront/logout', { method: 'POST' })

      setIsLoggedIn(false)
      setCustomer(null)

      clearCachedValue(loginStatusCacheKey)
      if (typeof window !== 'undefined') {
        localStorage.removeItem(`cart_${slug}`)
      }

      loginStatusFetchedRef.current = null

      window.location.href = `/store/${slug}`
    } catch (err) {
      console.error('Logout error:', err)
      setIsLoggedIn(false)
      setCustomer(null)
      clearCachedValue(loginStatusCacheKey)
    }
  }

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(price)
  }

  const navigation = [
    { name: 'Home', href: `/store/${slug}`, icon: Home },
    { name: 'Produk', href: `/store/${slug}/products`, icon: Package },
    ...(isLoggedIn ? [
      { name: 'Riwayat Transaksi', href: `/store/${slug}/orders`, icon: ShoppingBag }
    ] : []),
  ]

  const isActive = (href: string) => {
    if (href === `/store/${slug}`) {
      return pathname === href
    }
    return pathname?.startsWith(href)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
        {showExpiryWarning && isLoggedIn && (
          <div className="fixed top-0 left-0 right-0 bg-yellow-600 text-white px-4 py-2 z-[100] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              <span className="text-sm font-medium">
                Session akan berakhir. Klik untuk melanjutkan.
              </span>
            </div>
            <button
              onClick={dismissWarningAndExtend}
              className="px-3 py-1 bg-yellow-700 hover:bg-yellow-800 rounded text-sm font-medium transition-colors"
            >
              Lanjutkan Session
            </button>
          </div>
        )}
        <header className="lg:hidden fixed top-0 left-0 right-0 bg-slate-800/95 backdrop-blur-sm border-b border-slate-700 z-50">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center space-x-3">
              {storeLogo ? (
                <Image width={32} height={32} src={storeLogo} alt={storeName} className="w-8 h-8 rounded-lg" />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                  <Store className="w-5 h-5 text-white" />
                </div>
              )}
              <div>
                <h1 className="text-sm font-bold text-white">{storeName}</h1>
                {storeUsername && (
                  <p className="text-xs text-slate-400">@{storeUsername}</p>
                )}
              </div>
            </div>
            <HeaderCartButton slug={slug} />
          </div>
        </header>

        <div className="lg:hidden h-14"></div>

        <div className="hidden lg:block fixed top-4 right-4 z-50">
          <HeaderCartButton slug={slug} />
        </div>

        <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:w-64 bg-slate-800 border-r border-slate-700">
          <div className="flex flex-col h-full overflow-y-auto">
            <div className="shrink-0 p-6 border-b border-slate-700">
              <div className="flex items-center space-x-3 mb-4">
                {storeLogo ? (
                  <Image width={48} height={48} src={storeLogo} alt={storeName} className="w-12 h-12 rounded-lg" />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                    <Store className="w-6 h-6 text-white" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-bold text-white truncate">{storeName}</h2>
                  {storeUsername && (
                    <p className="text-sm text-slate-400 truncate">@{storeUsername}</p>
                  )}
                </div>
              </div>

              {isLoggedIn && customer ? (
                <div className="bg-slate-900/50 rounded-lg p-3 space-y-2">
                  <div className="flex items-center space-x-2">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${customer.is_admin
                      ? 'bg-gradient-to-br from-yellow-500 to-orange-600'
                      : 'bg-gradient-to-br from-green-500 to-blue-600'
                      }`}>
                      <User className="w-4 h-4 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-white truncate">{customer.first_name}</p>
                      <p className="text-xs text-slate-400">
                        {customer.is_admin ? 'Admin' : 'Customer'} • ID: {customer.telegram_id}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-700">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-slate-500">Saldo</p>
                        <p className="text-sm font-bold text-green-400">{formatPrice(customer.balance)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Total Order</p>
                        <p className="text-sm font-bold text-blue-400">{customer.total_orders}</p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <Link
                  href={`/store/${slug}/login`}
                  className="block w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-center rounded-lg transition-colors text-sm font-medium"
                >
                  Login
                </Link>
              )}
            </div>

            <nav className="flex-1 overflow-y-auto p-4 space-y-1">
              <p className="px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Navigasi
              </p>
              {navigation.map((item) => {
                const Icon = item.icon
                const active = isActive(item.href)
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={`
                    flex items-center space-x-3 px-3 py-2 rounded-lg transition-colors
                    ${active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-700 hover:text-white'
                      }
                  `}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-sm font-medium">{item.name}</span>
                  </Link>
                )
              })}
            </nav>

            <div className="shrink-0 p-4 border-t border-slate-700 space-y-2">
              {telegramLink && (
                <a
                  href={telegramLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center space-x-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors text-sm font-medium"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Buka Bot</span>
                </a>
              )}

              {!loadingContact && ownerContact?.hasContact && ownerContact.telegramLink && (
                <a
                  href={ownerContact.telegramLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center space-x-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all text-sm font-medium"
                  title={`Hubungi ${ownerContact.ownerName || 'Pemilik Bot'}`}
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Hubungi Pemilik</span>
                </a>
              )}

              {isLoggedIn && (
                <button
                  onClick={handleLogout}
                  className="flex items-center justify-center space-x-2 w-full px-4 py-2 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-lg transition-colors text-sm font-medium"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {sidebarOpen && (
          <>
            <div
              className="fixed inset-0 bg-black/50 z-40 lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="fixed top-14 left-0 bottom-14 z-50 w-64 bg-slate-800 border-r border-slate-700 lg:hidden overflow-y-auto">
              <div className="flex flex-col h-full">
                <div className="shrink-0 p-4 border-b border-slate-700">
                  {isLoggedIn && customer ? (
                    <div className="bg-slate-900/50 rounded-lg p-2 space-y-2">
                      <div className="flex items-center space-x-2">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center ${customer.is_admin
                          ? 'bg-gradient-to-br from-yellow-500 to-orange-600'
                          : 'bg-gradient-to-br from-green-500 to-blue-600'
                          }`}>
                          <User className="w-3.5 h-3.5 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-white truncate">{customer.first_name}</p>
                          <p className="text-[10px] text-slate-400">
                            {customer.is_admin ? 'Admin' : 'Customer'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <div>
                          <p className="text-slate-500">Saldo</p>
                          <p className="font-bold text-green-400">{formatPrice(customer.balance)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-slate-500">Order</p>
                          <p className="font-bold text-blue-400">{customer.total_orders}</p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <Link
                      href={`/store/${slug}/login`}
                      onClick={() => setSidebarOpen(false)}
                      className="block w-full px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-center rounded-lg transition-colors text-sm font-medium"
                    >
                      Login
                    </Link>
                  )}
                </div>

                <div className="p-4 space-y-2">
                  {telegramLink && (
                    <a
                      href={telegramLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setSidebarOpen(false)}
                      className="flex items-center justify-center space-x-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors text-sm font-medium"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Buka Bot</span>
                    </a>
                  )}

                  {!loadingContact && ownerContact?.hasContact && ownerContact.telegramLink && (
                    <a
                      href={ownerContact.telegramLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setSidebarOpen(false)}
                      className="flex items-center justify-center space-x-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all text-sm font-medium"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Hubungi Pemilik</span>
                    </a>
                  )}

                  {isLoggedIn && (
                    <button
                      onClick={() => {
                        handleLogout()
                        setSidebarOpen(false)
                      }}
                      className="flex items-center justify-center space-x-2 w-full px-4 py-2 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-lg transition-colors text-sm font-medium"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  )}
                </div>
              </div>
            </aside>
          </>
        )}

        <main className="flex-1 min-w-0 pb-20 lg:pb-0 lg:ml-64">
          {children}
        </main>

        <nav className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-slate-800/95 backdrop-blur-sm border-t border-slate-700 safe-area-pb">
          <div className="flex items-center justify-around py-2">
            {navigation.map((item) => {
              const Icon = item.icon
              const active = isActive(item.href)
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-lg transition-colors min-w-[60px] ${active
                    ? 'text-blue-400'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'text-blue-400' : ''}`} />
                  <span className="text-[10px] mt-0.5 font-medium">{item.name}</span>
                </Link>
              )
            })}
            <button
              onClick={() => setSidebarOpen(true)}
              className="flex flex-col items-center justify-center px-3 py-1.5 rounded-lg text-slate-400 hover:text-white transition-colors min-w-[60px]"
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 font-medium">Menu</span>
            </button>
          </div>
        </nav>
      </div>
  )
}

function HeaderCartButton({ slug }: { slug: string }) {
  const { getItemCount } = useCart()
  const itemCount = getItemCount()

  return (
    <Link
      href={`/store/${slug}/cart`}
      className="relative p-2 rounded-lg text-slate-400 hover:text-white transition-colors"
    >
      <div className="relative">
        <ShoppingCart className="w-6 h-6" />
        {itemCount > 0 && (
          <span className="absolute -top-2 -right-2 min-w-[16px] h-[16px] px-1 bg-orange-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
            {itemCount > 99 ? '99+' : itemCount}
          </span>
        )}
      </div>
    </Link>
  )
}
