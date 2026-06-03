'use client'

import { motion } from 'framer-motion'
import { ArrowRight, Bot, CheckCircle, ShoppingCart, Star, type LucideIcon, Zap } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useAuthUI } from '@/hooks/useSimpleAuth'
import { useState, useEffect } from 'react'

type HighlightCard = {
  icon: LucideIcon
  title: string
  description: string
  iconClassName: string
}

type HeroStat = {
  value: string
  label: string
}

const DEMO_VIDEO_URL = process.env.NEXT_PUBLIC_DEMO_VIDEO_URL || 'https://youtu.be/b0RCWoTx7bE?si=Kvp9Vh3CAPtYGxy0'

const CTA_BUTTON_BASE_CLASS = 'group text-white px-8 py-4 rounded-2xl font-semibold text-lg transition-all duration-300'
const PRIMARY_CTA_CLASS = `${CTA_BUTTON_BASE_CLASS} bg-gradient-to-r from-blue-500 to-blue-600 shadow-lg hover:shadow-xl`
const SECONDARY_CTA_CLASS = `${CTA_BUTTON_BASE_CLASS} bg-white/10 backdrop-blur-sm border border-white/20 hover:bg-white/20`
const DASHBOARD_CTA_CLASS = `${CTA_BUTTON_BASE_CLASS} bg-gradient-to-r from-green-500 to-green-600 shadow-lg hover:shadow-xl`
const FEATURE_CARD_CLASS = 'bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6 text-center hover:bg-slate-800/70 transition-all duration-300'

const HERO_CARDS: HighlightCard[] = [
  {
    icon: Bot,
    title: 'Smart AI Bot',
    description: 'Intelligent automation that understands your customers',
    iconClassName: 'bg-gradient-to-br from-blue-500 to-blue-600'
  },
  {
    icon: Zap,
    title: '24/7 Automation',
    description: 'Seamless transactions without interruption',
    iconClassName: 'bg-gradient-to-br from-blue-500 to-blue-600'
  },
  {
    icon: ShoppingCart,
    title: 'E-commerce Ready',
    description: 'Complete integration with your store systems',
    iconClassName: 'bg-gradient-to-br from-blue-500 to-blue-500'
  }
]

const HERO_STATS: HeroStat[] = [
  { value: '10,000+', label: 'Toko Digital Aktif' },
  { value: '99.9%', label: 'Uptime Guaranteed' },
  { value: '24/7', label: 'Customer Support' }
]

export function HeroSection() {
  const { isAuthenticated, shouldShowAuthButtons, getDashboardUrl, isLoading } = useAuthUI()
  const router = useRouter()
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  const handlePrimaryAction = () => {
    if (isAuthenticated) {
      router.push(getDashboardUrl())
    } else {
      router.push('/auth/register')
    }
  }

  const showGuestView = !isMounted || (!isLoading && shouldShowAuthButtons)
  const showAuthenticatedView = isMounted && !isLoading && isAuthenticated
  const ctaButtonClass = `${PRIMARY_CTA_CLASS} ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`

  return (
    <section className="relative min-h-screen flex items-center justify-center pt-16 px-4 sm:px-6 lg:px-8 overflow-hidden w-full">
      <div className="absolute inset-0 w-full">
        <div className="absolute top-20 left-4 sm:left-10 w-24 h-24 sm:w-32 sm:h-32 bg-blue-500/10 rounded-full blur-2xl" />
        <div className="absolute bottom-20 right-4 sm:right-10 w-32 h-32 sm:w-40 sm:h-40 bg-blue-500/10 rounded-full blur-2xl" />
        <div className="absolute top-1/2 right-8 sm:right-1/4 w-20 h-20 sm:w-24 sm:h-24 bg-blue-400/20 rounded-full blur-xl" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="inline-flex items-center gap-2 bg-blue-500/20 backdrop-blur-sm border border-blue-500/30 rounded-full px-6 py-2 mb-8 mt-12"
        >
          <Star className="w-4 h-4 text-blue-400" />
          <span className="text-white/90 text-sm font-medium">#1 TeleBot Automation Platform</span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
        >
          <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold mb-6 leading-tight" suppressHydrationWarning>
            <span className="text-white">
              From Zero to
            </span>
            {' '}
            <span className="bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
              Hero
            </span>
            <br />
            <span className="text-white/90">
              Transform Your Business with
            </span>
          </h1>
        </motion.div>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.4 }}
          className="text-lg md:text-xl text-white/70 mb-12 max-w-3xl mx-auto leading-relaxed"
        >
          Automate your entire e-commerce workflow with intelligent Telegram bots. Increase sales by 300% with proven automation strategies.
        </motion.p>

        {showGuestView && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.6 }}
            className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-16"
          >
            <motion.button
              onClick={handlePrimaryAction}
              disabled={isLoading}
              whileHover={{ scale: isLoading ? 1 : 1.05 }}
              whileTap={{ scale: isLoading ? 1 : 0.95 }}
              className={ctaButtonClass}
            >
              {isLoading ? (
                'Loading...'
              ) : (
                'Mulai Gratis'
              )}
              {!isLoading && (
                <ArrowRight className="inline ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
              )}
            </motion.button>

            <motion.a
              href={DEMO_VIDEO_URL}
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className={SECONDARY_CTA_CLASS}
            >
              Watch Demo
            </motion.a>
          </motion.div>
        )}

        {showAuthenticatedView && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.6 }}
            className="flex flex-col items-center mb-16"
          >
            <div className="bg-green-500/20 backdrop-blur-sm border border-green-500/30 rounded-2xl px-8 py-4 mb-4">
              <div className="flex items-center gap-2 text-green-400 font-semibold text-lg">
                <CheckCircle className="w-5 h-5" />
                <span>Welcome back! Ready to automate?</span>
              </div>
            </div>
            <motion.button
              onClick={() => router.push(getDashboardUrl())}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className={DASHBOARD_CTA_CLASS}
            >
              Continue to Dashboard
              <ArrowRight className="inline ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </motion.button>
          </motion.div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.8 }}
          className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto"
        >
          {HERO_CARDS.map(card => {
            const Icon = card.icon
            return (
              <div key={card.title} className={FEATURE_CARD_CLASS}>
                <div className={`${card.iconClassName} w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg`}>
                  <Icon className="w-7 h-7 text-white" />
                </div>
                <h3 className="text-white font-semibold mb-2">{card.title}</h3>
                <p className="text-white/60 text-sm">{card.description}</p>
              </div>
            )
          })}
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, delay: 1 }}
          className="flex flex-col md:flex-row gap-8 justify-center items-center mt-16 text-white/80"
        >
          {HERO_STATS.map((stat, index) => (
            <div key={stat.label} className="flex items-center gap-8">
              {index > 0 && <div className="hidden md:block w-px h-12 bg-white/20" />}
              <div className="text-center">
                <div className="text-3xl font-bold text-blue-400">{stat.value}</div>
                <div className="text-sm">{stat.label}</div>
              </div>
            </div>
          ))}
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1, delay: 1.5 }}
        className="absolute bottom-8 left-1/2 transform -translate-x-1/2"
      >
        <motion.div
          animate={{ y: [0, 10, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="w-6 h-10 border-2 border-white/30 rounded-full flex justify-center"
        >
          <motion.div
            animate={{ y: [0, 12, 0] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="w-1 h-3 bg-white/60 rounded-full mt-2"
          />
        </motion.div>
      </motion.div>
    </section>
  )
}
