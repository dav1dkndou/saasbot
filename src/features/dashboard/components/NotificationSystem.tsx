'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Portal } from '@/components/Portal'
import {
  Bell,
  CheckCircle,
  AlertCircle,
  Info,
  X,
  DollarSign,
  AlertTriangle,
  ShoppingCart,
  Bot,
  Eye,
  EyeOff,
  Clock,
  UserPlus,
  Banknote
} from 'lucide-react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { Database } from '@/lib/supabase'
import { useNotifications } from '@/hooks/useNotifications'
import { useAuth } from '@/contexts/auth'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  Notification,
  NotificationCategory,
  NotificationType
} from '@/features/notifications/types'

const DROPDOWN_OFFSET = 8
const POLLING_INTERVAL_MS = 180000
const FETCH_DEBOUNCE_MS = 3000
const NOTIFICATION_CHANNEL_PREFIX = 'notifications-'

const NOTIFICATION_ICON_MAP: Record<NotificationType, React.ReactElement> = {
  success: <CheckCircle className="w-5 h-5 text-green-500" />,
  error: <AlertCircle className="w-5 h-5 text-red-500" />,
  warning: <AlertTriangle className="w-5 h-5 text-yellow-500" />,
  info: <Info className="w-5 h-5 text-blue-500" />
}

const CATEGORY_ICON_MAP: Record<NotificationCategory, React.ReactElement> = {
  order: <ShoppingCart className="w-4 h-4" />,
  payment: <DollarSign className="w-4 h-4" />,
  withdrawal: <Banknote className="w-4 h-4" />,
  bot: <Bot className="w-4 h-4" />,
  customer: <UserPlus className="w-4 h-4" />,
  system: <AlertTriangle className="w-4 h-4" />
}

const DEFAULT_NOTIFICATION_ICON = <Info className="w-5 h-5 text-gray-500" />
const DEFAULT_CATEGORY_ICON = <Info className="w-4 h-4" />

const getRelativeTime = (timestamp: string) => {
  const date = new Date(timestamp)
  const now = new Date()
  const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60))

  if (diffInMinutes < 1) return 'Baru saja'
  if (diffInMinutes < 60) return `${diffInMinutes} menit lalu`
  if (diffInMinutes < 1440) return `${Math.floor(diffInMinutes / 60)} jam lalu`
  return `${Math.floor(diffInMinutes / 1440)} hari lalu`
}

export function NotificationSystem() {
  const supabase = createClientComponentClient<Database>()
  const { user } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [showUnreadOnly, setShowUnreadOnly] = useState(false)
  const notificationButtonRef = useRef<HTMLButtonElement>(null)
  const notificationDropdownRef = useRef<HTMLDivElement>(null)
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, right: 0 })

  const {
    notifications,
    unreadCount,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification
  } = useNotifications()

  const calculateDropdownPosition = useCallback(() => {
    if (notificationButtonRef.current) {
      const rect = notificationButtonRef.current.getBoundingClientRect()
      setDropdownPosition({
        top: rect.bottom + DROPDOWN_OFFSET,
        right: window.innerWidth - rect.right
      })
    }
  }, [])

  const filteredNotifications = showUnreadOnly
    ? notifications.filter(n => !n.read)
    : notifications

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.read) {
      markAsRead(notification.id)
    }

    if (notification.actionUrl) {
      window.location.href = notification.actionUrl
    }
  }

  const handleToggleDropdown = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsOpen(!isOpen)
  }

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        notificationDropdownRef.current &&
        !notificationDropdownRef.current.contains(event.target as Node) &&
        notificationButtonRef.current &&
        !notificationButtonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      calculateDropdownPosition()
      document.addEventListener('mousedown', handleClickOutside)
      window.addEventListener('resize', calculateDropdownPosition)
      return () => {
        document.removeEventListener('mousedown', handleClickOutside)
        window.removeEventListener('resize', calculateDropdownPosition)
      }
    }
    return () => { }
  }, [isOpen, calculateDropdownPosition])

  useEffect(() => {
    fetchNotifications()
  }, [fetchNotifications])

  useEffect(() => {
    const pollingInterval = setInterval(() => {
      if (!document.hidden) {
        fetchNotifications()
      }
    }, POLLING_INTERVAL_MS)

    return () => {
      clearInterval(pollingInterval)
    }
  }, [fetchNotifications])

  useEffect(() => {
    if (!user?.id) return

    let mounted = true
    let channel: RealtimeChannel | null = null
    let debounceTimeout: ReturnType<typeof setTimeout> | null = null

    const setupRealtimeSubscription = async () => {
      try {
        if (!mounted) {
          return
        }

        const debouncedFetch = () => {
          if (debounceTimeout) {
            clearTimeout(debounceTimeout)
          }

          debounceTimeout = setTimeout(() => {
            if (mounted && !document.hidden) {
              fetchNotifications()
            }
          }, FETCH_DEBOUNCE_MS)
        }

        channel = supabase
          .channel(`${NOTIFICATION_CHANNEL_PREFIX}${user.id}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'orders'
            },
            () => {
              debouncedFetch()
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'orders'
            },
            payload => {
              if (payload.new?.payment_status !== payload.old?.payment_status) {
                debouncedFetch()
              }
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'withdrawal_requests'
            },
            payload => {
              if (payload.new?.status !== payload.old?.status) {
                debouncedFetch()
              }
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'user_subscriptions'
            },
            payload => {
              if (payload.new?.status === 'active' && payload.new?.payment_status === 'paid') {
                debouncedFetch()
              }
            }
          )
          .subscribe()
      } catch {
        return
      }
    }

    setupRealtimeSubscription()

    return () => {
      mounted = false
      if (debounceTimeout) {
        clearTimeout(debounceTimeout)
      }
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [user?.id, supabase, fetchNotifications])


  return (
    <div className="relative">
      <button
        ref={notificationButtonRef}
        onClick={handleToggleDropdown}
        className="relative p-2 bg-slate-700/40 hover:bg-slate-700/60 border border-slate-600/50 rounded-xl transition-all duration-300"
      >
        <Bell className="w-5 h-5 text-white" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full min-w-[18px] h-[18px] flex items-center justify-center animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <Portal containerId="notification-dropdown-portal">
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          <div
            ref={notificationDropdownRef}
            className="fixed w-80 bg-slate-800/95 backdrop-blur-md border border-slate-600/50 rounded-2xl shadow-2xl max-h-96 overflow-hidden"
            style={{
              top: `${dropdownPosition.top}px`,
              right: `${dropdownPosition.right}px`,
              zIndex: 999999
            }}
          >
            <div className="p-4 border-b border-slate-600/50">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-white font-semibold flex items-center gap-2">
                  <Bell className="w-4 h-4" />
                  Notifikasi
                </h3>
                <button
                  onClick={() => setIsOpen(false)}
                  className="text-white/60 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <button
                  onClick={() => setShowUnreadOnly(!showUnreadOnly)}
                  className="flex items-center gap-2 text-sm text-white/70 hover:text-white transition-colors"
                >
                  {showUnreadOnly ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {showUnreadOnly ? 'Tampilkan Semua' : 'Belum Dibaca'}
                </button>

                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    className="text-sm text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    Tandai Semua Dibaca
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto">
              {filteredNotifications.length === 0 ? (
                <div className="p-6 text-center">
                  <Bell className="w-12 h-12 text-white/30 mx-auto mb-3" />
                  <p className="text-white/60">
                    {showUnreadOnly ? 'Tidak ada notifikasi baru' : 'Tidak ada notifikasi'}
                  </p>
                </div>
              ) : (
                <div className="p-2">
                  {filteredNotifications.map((notification) => (
                    <div
                      key={notification.id}
                      className={`p-3 rounded-xl mb-2 border transition-all duration-300 hover:bg-slate-700/50 cursor-pointer ${notification.read
                        ? 'bg-slate-700/20 border-slate-600/30'
                        : 'bg-slate-700/40 border-slate-500/50'
                        }`}
                      onClick={() => handleNotificationClick(notification)}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 mt-1">
                          {NOTIFICATION_ICON_MAP[notification.type] || DEFAULT_NOTIFICATION_ICON}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <h4 className={`text-sm font-medium truncate ${notification.read ? 'text-white/70' : 'text-white'
                              }`}>
                              {notification.title}
                            </h4>
                            <div className="flex items-center gap-1 text-white/50">
                              {CATEGORY_ICON_MAP[notification.category] || DEFAULT_CATEGORY_ICON}
                            </div>
                            {!notification.read && (
                              <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0" />
                            )}
                          </div>

                          <p className={`text-xs mb-2 ${notification.read ? 'text-white/50' : 'text-white/70'
                            }`}>
                            {notification.message}
                          </p>

                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1 text-white/40 text-xs">
                              <Clock className="w-3 h-3" />
                              {getRelativeTime(notification.timestamp)}
                            </div>

                            <div className="flex items-center gap-1">
                              {!notification.read && (
                                <button
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    markAsRead(notification.id)
                                  }}
                                  className="text-blue-400 hover:text-blue-300 text-xs transition-colors"
                                >
                                  Tandai Dibaca
                                </button>
                              )}
                              <button
                                onClick={(event) => {
                                  event.stopPropagation()
                                  deleteNotification(notification.id)
                                }}
                                className="text-red-400 hover:text-red-300 transition-colors p-1"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {filteredNotifications.length > 0 && (
              <div className="p-3 border-t border-slate-600/50 text-center">
                <button className="text-sm text-blue-400 hover:text-blue-300 transition-colors">
                  Lihat Semua Notifikasi
                </button>
              </div>
            )}
          </div>
        </Portal>
      )}
    </div>
  )
}
