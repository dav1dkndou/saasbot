'use client'

import { motion } from 'framer-motion'
import { Settings, TrendingUp, type LucideIcon, Zap } from 'lucide-react'
import { usePublicSystemSettings } from '@/features/system-setting'
import { chatMessages, defaultSteps, iconMapSteps, bottomStats, iconMapStats } from '@/constant/global'
import type { ChatMessage, Step } from '@/types/constant'

type StatItem = {
  number: string
  label: string
  icon: keyof typeof iconMapStats
}

const STEP_CARD_CLASS = 'group bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6 hover:bg-slate-800/60 transition-all duration-300'
const STAT_CARD_CLASS = 'bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-6 text-center hover:bg-white/10 transition-all duration-300'

const isStep = (value: unknown): value is Step => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.icon === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.description === 'string' &&
    typeof candidate.details === 'string' &&
    typeof candidate.color === 'string'
  )
}

const normalizeSteps = (value: unknown): Step[] => {
  if (!Array.isArray(value)) {
    return defaultSteps
  }

  const normalized = value.filter(isStep)
  return normalized.length > 0 ? normalized : defaultSteps
}

const isStatItem = (value: unknown): value is StatItem => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.number === 'string' &&
    typeof candidate.label === 'string' &&
    typeof candidate.icon === 'string' &&
    candidate.icon in iconMapStats
  )
}

const normalizedBottomStats = bottomStats.filter(isStatItem)

const ChatProduct = ({ chat }: { chat: ChatMessage }) => {
  if (!chat.product) {
    return null
  }

  return (
    <div className="mt-2 bg-white/10 rounded p-2">
      <div className="text-xs text-white">{chat.product.name}</div>
      <div className="text-xs text-white/90">{chat.product.price}</div>
      <div className="text-xs text-white/60">{chat.product.stock}</div>
      <div className="text-xs text-blue-300 mt-1">{chat.product.button}</div>
    </div>
  )
}

const ChatPayment = ({ chat }: { chat: ChatMessage }) => {
  if (!chat.payment) {
    return null
  }

  return (
    <div className="mt-2 bg-white/10 rounded p-2">
      <div className="text-xs text-white/90">{chat.payment.text}</div>
      <div className="text-xs text-green-400 mt-1">{chat.payment.qr}</div>
      <div className="text-xs text-white/60 mt-1">{chat.payment.expired}</div>
    </div>
  )
}

const ChatDelivery = ({ chat }: { chat: ChatMessage }) => {
  if (!chat.delivery) {
    return null
  }

  return (
    <div className="mt-2 bg-white/10 rounded p-2">
      <div className="text-xs text-white">{chat.delivery.title}</div>
      <div className="text-xs text-white/80">{chat.delivery.email}</div>
      <div className="text-xs text-white/80">{chat.delivery.password}</div>
    </div>
  )
}

const ChatButtons = ({ chat }: { chat: ChatMessage }) => {
  if (!chat.buttons) {
    return null
  }

  return (
    <div className="mt-2 space-y-1">
      {chat.buttons.map((button, index) => (
        <div key={`${chat.sender}-${index}`} className="bg-white/10 rounded px-2 py-1 text-xs">
          {button}
        </div>
      ))}
    </div>
  )
}

const renderStepIcon = (iconKey: string): LucideIcon => iconMapSteps[iconKey] || Settings

export function HowItWorksSection() {
  const { getSetting } = usePublicSystemSettings()
  const steps = normalizeSteps(getSetting('how_it_works_steps', defaultSteps))
  const sectionTitle = getSetting('how_it_works_title', 'How It Works')
  const sectionSubtitle = getSetting('how_it_works_subtitle', 'From zero to profitable digital store in just 4 simple steps')

  return (
    <section id="how-it-works" className="py-20 px-4 sm:px-6 lg:px-8 relative">
      <div className="absolute inset-0">
        <div className="absolute top-1/4 right-1/4 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 left-1/4 w-80 h-80 bg-green-500/10 rounded-full blur-3xl" />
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
              {sectionTitle}
            </span>
          </h2>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            {sectionSubtitle}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-8">
            {steps.map((step, index) => {
              const Icon = renderStepIcon(step.icon)
              return (
                <motion.div
                  key={`${step.title}-${index}`}
                  initial={{ opacity: 0, x: -50 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.6, delay: index * 0.2 }}
                  viewport={{ once: true }}
                  whileHover={{ scale: 1.02 }}
                  className={STEP_CARD_CLASS}
                >
                  <div className="flex items-start gap-4">
                    <div className={`bg-gradient-to-br ${step.color} w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 group-hover:scale-110 transition-transform duration-300 shadow-lg`}>
                      <Icon className="w-6 h-6 text-white" />
                    </div>

                    <div className="flex-1">
                      <h3 className="text-xl font-semibold text-white mb-2 group-hover:text-blue-300 transition-colors">
                        {step.title}
                      </h3>
                      <p className="text-white/80 mb-3 group-hover:text-white/90 transition-colors">
                        {step.description}
                      </p>
                      <div className="text-sm text-white/60 group-hover:text-white/80 transition-colors whitespace-pre-line">
                        {step.details}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>

          <motion.div
            initial={{ opacity: 0, x: 50 }}
            whileInView={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8 }}
            viewport={{ once: true }}
            className="relative"
          >
            <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 rounded-3xl p-8 border border-slate-700/50 backdrop-blur-sm">
              <div className="bg-gradient-to-r from-blue-500/20 to-blue-600/20 rounded-2xl p-6 mb-6 border border-blue-500/30">
                <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
                  Bot Preview - Contoh Order
                </h3>
                <div className="space-y-3">
                  {chatMessages.map((chat, index) => (
                    <div key={`${chat.sender}-${index}`} className={`rounded-lg p-3 ${chat.style.container}`}>
                      <div className={`text-sm ${chat.style.sender}`}>{chat.sender}:</div>
                      <div className={chat.style.message}>{chat.message}</div>
                      {chat.submessage && <div className="text-white/80 text-xs mt-1">{chat.submessage}</div>}
                      <ChatButtons chat={chat} />
                      <ChatProduct chat={chat} />
                      <ChatPayment chat={chat} />
                      <ChatDelivery chat={chat} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-green-500/20 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-green-400">98%</div>
                  <div className="text-sm text-white/80">Response Rate</div>
                </div>
                <div className="bg-blue-500/20 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-blue-400">&lt; 1s</div>
                  <div className="text-sm text-white/80">Avg Response</div>
                </div>
              </div>
            </div>

            <motion.div
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 3, repeat: Infinity }}
              className="absolute -top-4 -right-4 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full p-3 shadow-lg"
            >
              <Zap className="w-6 h-6 text-white" />
            </motion.div>

            <motion.div
              animate={{ y: [0, 10, 0] }}
              transition={{ duration: 3, repeat: Infinity, delay: 1.5 }}
              className="absolute -bottom-4 -left-4 bg-gradient-to-r from-blue-500 to-green-500 rounded-full p-3 shadow-lg"
            >
              <TrendingUp className="w-6 h-6 text-white" />
            </motion.div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          viewport={{ once: true }}
          className="mt-16 grid grid-cols-1 md:grid-cols-4 gap-6"
        >
          {normalizedBottomStats.map((stat, index) => {
            const Icon = iconMapStats[stat.icon]
            return (
              <motion.div
                key={index}
                whileHover={{ scale: 1.05 }}
                className={STAT_CARD_CLASS}
              >
                <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl flex items-center justify-center">
                  <Icon className="w-6 h-6 text-white" />
                </div>
                <div className="text-2xl font-bold text-white mb-1">{stat.number}</div>
                <div className="text-white/70">{stat.label}</div>
              </motion.div>
            )
          })}
        </motion.div>
      </div>
    </section>
  )
}
