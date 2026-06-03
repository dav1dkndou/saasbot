'use client'

import { motion } from 'framer-motion'
import { usePublicSystemSettingsContext } from '@/contexts/SystemSettingsContext'
import Link from 'next/link'
import { defaultFeatures, iconMap } from '@/constant/global'
import type { Feature } from '@/types/constant'
import { Star } from 'lucide-react'

const FEATURES_SECTION_CLASS = 'py-20 px-4 sm:px-6 lg:px-8 relative'
const FEATURES_GRID_CLASS = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8'
const FEATURE_CARD_CLASS =
  'group bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-8 hover:bg-slate-800/60 transition-all duration-300'

const CONTAINER_VARIANTS = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
    },
  },
}

const ITEM_VARIANTS = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.5,
    },
  },
}

function normalizeFeatures(input: unknown): Feature[] {
  if (!Array.isArray(input)) {
    return defaultFeatures
  }

  return input as Feature[]
}

export function FeaturesSection() {
  const { getSetting } = usePublicSystemSettingsContext()
  const featuresFromSettings = getSetting('features_list', defaultFeatures)
  const features = normalizeFeatures(featuresFromSettings)

  return (
    <section id="features" className={FEATURES_SECTION_CLASS}>
      <div className="absolute inset-0">
        <div className="absolute top-1/3 left-0 w-72 h-72 bg-blue-500/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/3 right-0 w-72 h-72 bg-blue-500/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <h2 className="text-3xl md:text-5xl font-bold text-white mb-6">
            <span className="bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
              {getSetting('features_title', 'Powerful Features')}
            </span>
          </h2>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            {getSetting('features_subtitle', 'Everything you need to automate your e-commerce business with intelligent Telegram bots')}
          </p>
        </motion.div>

        <motion.div
          variants={CONTAINER_VARIANTS}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          className={FEATURES_GRID_CLASS}
        >
          {features.map((feature, index) => {
            const Icon = iconMap[feature.icon] || Star
            return (
              <motion.div
                key={index}
                variants={ITEM_VARIANTS}
                whileHover={{ scale: 1.05 }}
                className={FEATURE_CARD_CLASS}
              >
                <div className={`bg-gradient-to-br ${feature.color} w-16 h-16 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300 shadow-lg`}>
                  <Icon className="w-7 h-7 text-white" />
                </div>

                <h3 className="text-xl font-semibold text-white mb-4 group-hover:text-blue-300 transition-colors">
                  {feature.title}
                </h3>

                <p className="text-white/60 leading-relaxed group-hover:text-white/80 transition-colors">
                  {feature.description}
                </p>
              </motion.div>
            )
          })}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          viewport={{ once: true }}
          className="text-center mt-16"
        >
          <div className="bg-gradient-to-r from-blue-500/20 to-blue-600/20 backdrop-blur-sm border border-blue-500/30 rounded-3xl p-8">
            <h3 className="text-2xl font-bold text-white mb-4">
              Ready to Transform Your Business?
            </h3>
            <p className="text-white/70 mb-6">
              Join 10,000+ businesses that have increased sales by 300% with our automation platform!
            </p>
            <Link href="/auth/register">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="bg-gradient-to-r from-blue-500 to-blue-600 text-white px-8 py-3 rounded-2xl font-semibold hover:shadow-lg hover:shadow-blue-500/25 transition-all duration-300"
              >
                Start Free Trial
              </motion.button>
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
