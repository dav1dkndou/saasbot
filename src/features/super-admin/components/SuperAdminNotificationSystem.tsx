'use client'

import { memo, useState, useEffect, useRef, useCallback, useMemo, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Bell, Users, X, Eye, EyeOff, CheckCircle, AlertCircle, Info, DollarSign } from 'lucide-react'
import { toast } from 'sonner'
import { useSuperAdminUsers } from '../hooks/useSuperAdminUsers'

const CLOCK_UPDATE_INTERVAL_MS = 60000
const CLICK_OUTSIDE_DELAY_MS = 100
const SYSTEM_NOTIFICATION_MIN_NEW_USERS = 5
const SYSTEM_NOTIFICATION_MIN_TRIAL_USERS = 10

type NotificationType = 'user_registration' | 'payment' | 'system' | 'warning'

interface Notification {
  id: string
  type: NotificationType
  title: string
  message: string
  timestamp: Date
  read: boolean
  data?: unknown
}

function sortNotificationsByTimestampDesc(items: Notification[]): Notification[] {
  return items.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
}

function mergeNotifications(current: Notification[], incoming: Notification[]): Notification[] {
  const existingIds = new Set(current.map(item => item.id))
  const newItems = incoming.filter(item => !existingIds.has(item.id))
  if (newItems.length === 0) {
    return current
  }

  return sortNotificationsByTimestampDesc([...current, ...newItems])
}

function getRelativeTime(clientTime: Date | null, timestamp: Date): string {
  if (!clientTime) {
    return 'Loading...'
  }

  const diff = clientTime.getTime() - timestamp.getTime()
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (days > 0) {
    return `${days}d ago`
  }

  if (hours > 0) {
    return `${hours}h ago`
  }

  if (minutes > 0) {
    return `${minutes}m ago`
  }

  return 'Just now'
}

function SuperAdminNotificationSystemComponent() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [showUnreadOnly, setShowUnreadOnly] = useState(true)
  const [mounted, setMounted] = useState(false)
  const [clientTime, setClientTime] = useState<Date | null>(null)

  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const { newUsers, stats, loading } = useSuperAdminUsers()

  const unreadCount = useMemo(() =>
    notifications.filter(n => !n.read).length,
    [notifications]
  )

  const filteredNotifications = useMemo(() =>
    showUnreadOnly
      ? notifications.filter(n => !n.read)
      : notifications,
    [notifications, showUnreadOnly]
  )

  const handleTogglePanel = useCallback((event: ReactMouseEvent) => {
    event.preventDefault()
    event.stopPropagation()

    setIsOpen(prev => !prev)
  }, [])

  const handleClosePanel = useCallback((event?: ReactMouseEvent) => {
    if (event) {
      event.preventDefault()
      event.stopPropagation()
    }
    setIsOpen(false)
  }, [])

  const markAsRead = useCallback((notificationId: string) => {
    setNotifications(prev =>
      prev.map(n => n.id === notificationId ? { ...n, read: true } : n)
    )
  }, [])

  const markAllAsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }, [])

  const getNotificationIcon = useCallback((type: NotificationType) => {
    switch (type) {
      case 'user_registration':
        return <Users className="w-4 h-4 text-blue-400" />
      case 'payment':
        return <DollarSign className="w-4 h-4 text-green-400" />
      case 'warning':
        return <AlertCircle className="w-4 h-4 text-yellow-400" />
      case 'system':
        return <Info className="w-4 h-4 text-purple-400" />
      default:
        return <Bell className="w-4 h-4 text-gray-400" />
    }
  }, [])

  const formatTimeAgo = useCallback((timestamp: Date) => {
    return getRelativeTime(clientTime, timestamp)
  }, [clientTime])

  useEffect(() => {
    setMounted(true)
    setClientTime(new Date())

    const interval = setInterval(() => {
      setClientTime(new Date())
    }, CLOCK_UPDATE_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node

      if (
        buttonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return
      }

      setIsOpen(false)
    }

    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside)
    }, CLICK_OUTSIDE_DELAY_MS)

    return () => {
      clearTimeout(timeoutId)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  useEffect(() => {
    if (newUsers.length === 0) {
      return
    }

    const userNotifications: Notification[] = newUsers.map(user => ({
      id: `user-${user.id}`,
      type: 'user_registration',
      title: 'New User Registration',
      message: `${user.full_name || user.email} has registered${user.is_trial ? ' (Trial)' : ''}`,
      timestamp: new Date(user.created_at),
      read: false,
      data: user,
    }))

    setNotifications(prev => mergeNotifications(prev, userNotifications))
  }, [newUsers])

  useEffect(() => {
    if (!stats || loading || !clientTime) {
      return
    }

    const systemNotifications: Notification[] = []

    if (stats.total_users > 0 && newUsers.length >= SYSTEM_NOTIFICATION_MIN_NEW_USERS) {
      systemNotifications.push({
        id: `growth-${stats.total_users}-${newUsers.length}`,
        type: 'system',
        title: 'High User Growth',
        message: `${newUsers.length} new users registered recently. Total users: ${stats.total_users}`,
        timestamp: clientTime,
        read: false,
        data: { growth: newUsers.length, total: stats.total_users },
      })
    }

    if (stats.trial_users > SYSTEM_NOTIFICATION_MIN_TRIAL_USERS) {
      systemNotifications.push({
        id: `trial-${stats.trial_users}`,
        type: 'warning',
        title: 'Many Trial Users',
        message: `${stats.trial_users} users are currently on trial. Consider follow-up campaigns.`,
        timestamp: clientTime,
        read: false,
        data: { trial_count: stats.trial_users },
      })
    }

    if (systemNotifications.length > 0) {
      setNotifications(prev => mergeNotifications(prev, systemNotifications))
    }
  }, [stats?.total_users, stats?.trial_users, newUsers.length, loading, clientTime, stats])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleTogglePanel}
        className="relative p-2.5 bg-slate-700/40 hover:bg-slate-700/60 border border-slate-600/50 rounded-xl transition-all duration-300 group"
        aria-label="Toggle notifications"
        aria-expanded={isOpen}
      >
        <Bell className="w-5 h-5 text-white/70 group-hover:text-white transition-colors" />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-medium animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {mounted && clientTime && createPortal(
        <AnimatePresence>
          {isOpen && (
            <>
              <div
                className="fixed inset-0 z-[9998] bg-black/20 backdrop-blur-sm"
                onClick={handleClosePanel}
              />

              <motion.div
                ref={panelRef}
                initial={{ opacity: 0, y: -20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -20, scale: 0.95 }}
                className="fixed top-20 right-3 sm:right-6 z-[9999] w-[calc(100vw-24px)] sm:w-96 max-w-sm sm:max-w-none bg-slate-800/95 backdrop-blur-xl border border-slate-600/50 rounded-2xl shadow-2xl max-h-[600px] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="p-3 sm:p-4 border-b border-slate-600/50 bg-slate-900/50">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-white font-semibold flex items-center gap-2 text-sm sm:text-base">
                      <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400" />
                      <span className="hidden sm:inline">Super Admin Notifications</span>
                      <span className="sm:hidden">Notifications</span>
                    </h3>
                    <button
                      type="button"
                      onClick={handleClosePanel}
                      className="text-white/60 hover:text-white transition-colors p-1 hover:bg-slate-700/50 rounded-lg"
                      title="Close notifications"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setShowUnreadOnly(!showUnreadOnly)
                      }}
                      className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm text-white/70 hover:text-white transition-colors px-2 py-1 rounded-lg hover:bg-slate-700/30"
                    >
                      {showUnreadOnly ? <Eye className="w-3 h-3 sm:w-4 sm:h-4" /> : <EyeOff className="w-3 h-3 sm:w-4 sm:h-4" />}
                      <span className="hidden sm:inline">{showUnreadOnly ? 'Show All' : 'Unread Only'}</span>
                      <span className="sm:hidden">{showUnreadOnly ? 'All' : 'New'}</span>
                    </button>

                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          markAllAsRead()
                          toast.success('All notifications marked as read')
                        }}
                        className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm text-white/70 hover:text-white transition-colors px-2 py-1 rounded-lg hover:bg-slate-700/30"
                      >
                        <CheckCircle className="w-3 h-3 sm:w-4 sm:h-4" />
                        <span className="hidden sm:inline">Mark All Read</span>
                        <span className="sm:hidden">Read</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-96 overflow-y-auto">
                  {filteredNotifications.length === 0 ? (
                    <div className="p-4 sm:p-6 text-center text-white/50">
                      <Bell className="w-8 h-8 sm:w-12 sm:h-12 mx-auto mb-3 opacity-30" />
                      <p className="text-xs sm:text-sm">
                        {showUnreadOnly ? 'No unread notifications' : 'No notifications yet'}
                      </p>
                    </div>
                  ) : (
                    <div className="p-1 sm:p-2">
                      {filteredNotifications.map((notification) => (
                        <div
                          key={notification.id}
                          className={`p-2 sm:p-3 mb-2 rounded-xl border transition-all duration-200 cursor-pointer hover:bg-slate-700/30 ${notification.read
                            ? 'bg-slate-800/30 border-slate-700/30 opacity-70'
                            : 'bg-slate-700/50 border-slate-600/50'
                            }`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!notification.read) {
                              markAsRead(notification.id)
                            }
                          }}
                        >
                          <div className="flex items-start gap-2 sm:gap-3">
                            <div className="flex-shrink-0 mt-0.5">
                              {getNotificationIcon(notification.type)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between mb-1">
                                <h4 className="text-xs sm:text-sm font-medium text-white truncate">
                                  {notification.title}
                                </h4>
                                <span className="text-xs text-white/50 flex-shrink-0 ml-2">
                                  {formatTimeAgo(notification.timestamp)}
                                </span>
                              </div>
                              <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                                {notification.message}
                              </p>
                              {!notification.read && (
                                <div className="w-2 h-2 bg-blue-400 rounded-full mt-2"></div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3 sm:p-4 border-t border-slate-600/50 bg-slate-900/50">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setNotifications([])
                      toast.success('All notifications cleared')
                    }}
                    className="px-3 sm:px-4 py-1.5 sm:py-2 bg-slate-700/50 hover:bg-slate-700 text-white/70 hover:text-white rounded-lg text-xs sm:text-sm transition-colors"
                  >
                    Clear All
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  )
}

export const SuperAdminNotificationSystem = memo(SuperAdminNotificationSystemComponent)
