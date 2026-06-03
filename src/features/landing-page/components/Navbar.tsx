'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { Bot, Menu, X } from 'lucide-react'
import { useEffect, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePublicSystemSettings } from '@/contexts/SystemSettingsContext'
import { SmartLoginButton } from '@/components/SmartLoginButton'
import { useInstantAuthUI } from '@/hooks/useInstantAuth'
import { defaultNavbarLinks } from '@/constant/global'
import { useProfile } from '@/features/profile'

const DESKTOP_LINK_CLASS = 'text-white/80 hover:text-blue-300 px-3 py-2 rounded-lg transition-all duration-200 hover:bg-slate-800/50'
const DESKTOP_PRIMARY_BUTTON_CLASS = 'bg-gradient-to-r from-blue-500 to-blue-600 text-white px-6 py-2.5 rounded-xl font-semibold hover:shadow-lg hover:shadow-blue-500/25 transition-all duration-300 hover:from-blue-400 hover:to-blue-500'
const DESKTOP_DASHBOARD_BUTTON_CLASS = 'bg-gradient-to-r from-green-500 to-green-600 text-white px-6 py-2.5 rounded-xl font-semibold hover:shadow-lg hover:shadow-green-500/25 transition-all duration-300 hover:from-green-400 hover:to-green-500'
const MOBILE_LINK_CLASS = 'flex items-center text-white/80 hover:text-blue-300 px-4 py-3 rounded-lg transition-all duration-200 hover:bg-slate-800/50 group'
const MOBILE_LOGIN_BUTTON_CLASS = 'w-full flex items-center justify-center text-white/80 hover:text-blue-300 px-4 py-3 rounded-xl border border-slate-700/50 hover:border-blue-500/50 transition-all duration-200 hover:bg-slate-800/50 group'
const MOBILE_PRIMARY_BUTTON_CLASS = 'w-full bg-gradient-to-r from-blue-500 to-blue-600 text-white px-4 py-3 rounded-xl font-semibold hover:shadow-lg hover:shadow-blue-500/25 transition-all duration-300 hover:from-blue-400 hover:to-blue-500 flex items-center justify-center group'
const MOBILE_DASHBOARD_BUTTON_CLASS = 'w-full bg-gradient-to-r from-green-500 to-green-600 text-white px-4 py-3 rounded-xl font-semibold hover:shadow-lg hover:shadow-green-500/25 transition-all duration-300 hover:from-green-400 hover:to-green-500 flex items-center justify-center group'

const MENU_ICON_TRANSITION = { duration: 0.2 }
const MENU_PANEL_TRANSITION = { duration: 0.2 }
const LOGO_FALLBACK_NAME = 'RuncubesApps'

export function Navbar() {
  const [isOpen, setIsOpen] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const { getSetting } = usePublicSystemSettings()
  const {
    isLoading,
    isAuthenticated,
    showAuthButtons,
    showDashboard,
    getDashboardUrl
  } = useInstantAuthUI()
  const { data: profile } = useProfile({ enabled: isAuthenticated })

  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    const handleClickOutside = () => {
      if (isOpen) setIsOpen(false)
    }

    if (isOpen) {
      document.addEventListener('click', handleClickOutside)
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }

    return () => {
      document.removeEventListener('click', handleClickOutside)
      document.body.style.overflow = 'unset'
    }
  }, [isOpen])

  const handleMenuClick = (e: MouseEvent) => {
    e.stopPropagation()
  }

  const closeMenu = () => setIsOpen(false)
  const toggleMenu = (e: MouseEvent) => {
    e.stopPropagation()
    setIsOpen(prev => !prev)
  }

  const getStringSetting = (key: string, fallback = '') => {
    const value = getSetting(key, fallback)
    return typeof value === 'string' ? value : fallback
  }

  const navbarLogo = isMounted ? getStringSetting('navbar_logo') : ''
  const siteName = getStringSetting('site_name', LOGO_FALLBACK_NAME)
  const hasProfile = Boolean(profile?.id)
  const shouldShowRegister = showAuthButtons && !hasProfile

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-gradient-to-r from-slate-900/95 to-slate-800/95 backdrop-blur-sm border-b border-slate-700/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link href="/" onClick={closeMenu}>
            <motion.div
              className="flex items-center space-x-2 cursor-pointer"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              {navbarLogo ? (
                <div className="relative h-8 w-8">
                  <Image
                    src={navbarLogo}
                    alt="Logo"
                    width={32}
                    height={32}
                    className="object-contain"
                    priority
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                      e.currentTarget.nextElementSibling?.classList.remove('hidden')
                    }}
                  />
                </div>
              ) : null}
              <Bot className={`h-8 w-8 text-purple-400 ${navbarLogo ? 'hidden' : ''}`} />
              <span className="text-xl font-bold text-white" suppressHydrationWarning>{siteName}</span>
            </motion.div>
          </Link>

          <div className="hidden md:flex items-center space-x-6">
            {defaultNavbarLinks.map(link => (
              <Link
                key={link.href}
                href={link.href}
                className={DESKTOP_LINK_CLASS}
              >
                {link.label}
              </Link>
            ))}

            <div className="flex items-center space-x-3 ml-4">
              {showAuthButtons ? (
                <>
                  <SmartLoginButton className="text-white/80 hover:text-blue-300 px-4 py-2 rounded-lg transition-all duration-200 hover:bg-slate-800/50">
                    Masuk
                  </SmartLoginButton>
                  {shouldShowRegister ? (
                    <Link href="/auth/register">
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className={DESKTOP_PRIMARY_BUTTON_CLASS}
                      >
                        Mulai Gratis
                      </motion.button>
                    </Link>
                  ) : null}
                </>
              ) : showDashboard ? (
                <Link href={getDashboardUrl()}>
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className={DESKTOP_DASHBOARD_BUTTON_CLASS}
                  >
                    Dashboard
                  </motion.button>
                </Link>
              ) : isLoading ? (
                <div className="bg-slate-700 text-white/60 px-6 py-2.5 rounded-xl font-semibold">
                  Loading...
                </div>
              ) : null}
            </div>
          </div>

          <div className="md:hidden">
            <motion.button
              onClick={toggleMenu}
              className="text-white/80 hover:text-blue-300 p-2 rounded-lg transition-colors duration-200 hover:bg-slate-800/50"
              whileTap={{ scale: 0.95 }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={isOpen ? 'close' : 'open'}
                  initial={{ opacity: 0, rotate: -90 }}
                  animate={{ opacity: 1, rotate: 0 }}
                  exit={{ opacity: 0, rotate: 90 }}
                  transition={MENU_ICON_TRANSITION}
                >
                  {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                </motion.div>
              </AnimatePresence>
            </motion.button>
          </div>
        </div>

        <AnimatePresence>
          {isOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 md:hidden"
                onClick={closeMenu}
              />
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={MENU_PANEL_TRANSITION}
                className="absolute top-full left-0 right-0 bg-slate-900/95 backdrop-blur-xl border-b border-slate-700/50 shadow-2xl z-50"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.98)' }}
                onClick={handleMenuClick}
              >
                <div className="max-w-7xl mx-auto px-4">
                  <div className="flex flex-col py-4">
                    {defaultNavbarLinks.map(link => (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={closeMenu}
                        className={MOBILE_LINK_CLASS}
                      >
                        <span className="ml-3 font-medium">{link.mobileLabel || link.label}</span>
                      </Link>
                    ))}

                    <div className="border-t border-slate-700/50 mt-4 pt-4 space-y-3">
                      {showAuthButtons ? (
                        <>
                          <div onClick={closeMenu}>
                            <SmartLoginButton className={MOBILE_LOGIN_BUTTON_CLASS}>
                              <span className="ml-2 font-medium">Masuk</span>
                            </SmartLoginButton>
                          </div>
                          {shouldShowRegister ? (
                            <Link href="/auth/register" onClick={closeMenu}>
                              <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                                className={MOBILE_PRIMARY_BUTTON_CLASS}
                              >
                                <span className="ml-2">Mulai Gratis</span>
                              </motion.button>
                            </Link>
                          ) : null}
                        </>
                      ) : showDashboard ? (
                        <Link href={getDashboardUrl()} onClick={closeMenu}>
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className={MOBILE_DASHBOARD_BUTTON_CLASS}
                          >
                            <span className="ml-2">Dashboard</span>
                          </motion.button>
                        </Link>
                      ) : isLoading ? (
                        <div className="w-full bg-slate-700 text-white/60 px-4 py-3 rounded-xl font-semibold flex items-center justify-center">
                          <span className="ml-2">Loading...</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </nav>
  )
}
