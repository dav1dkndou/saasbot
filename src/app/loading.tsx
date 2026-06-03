'use client'

import { usePublicSystemSettings } from '@/features/system-setting'
import { motion } from 'framer-motion'
import { Bot, Zap } from 'lucide-react'
import { useMemo } from 'react'

const PARTICLE_PRESETS = [
  { left: '10%', top: '18%', duration: 4.1, delay: 0.1 },
  { left: '22%', top: '74%', duration: 5.2, delay: 0.3 },
  { left: '35%', top: '28%', duration: 4.7, delay: 0.5 },
  { left: '49%', top: '62%', duration: 4.5, delay: 0.8 },
  { left: '58%', top: '16%', duration: 5.4, delay: 1.0 },
  { left: '71%', top: '40%', duration: 4.8, delay: 1.2 },
  { left: '84%', top: '68%', duration: 5.1, delay: 1.4 },
  { left: '92%', top: '24%', duration: 4.3, delay: 1.6 }
]

const FEATURE_ITEMS = [
  { icon: Bot, text: 'Bot Automation' },
  { icon: Zap, text: 'Fast Performance' },
  { icon: Bot, text: 'Smart Features' }
]

export default function Loading() {
  const { getSetting } = usePublicSystemSettings()
  const siteName = useMemo(() => getSetting('site_name', 'RuncubesApps'), [getSetting])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-400/5 rounded-full blur-3xl animate-pulse" />
      </div>

      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {PARTICLE_PRESETS.map((particle, i) => (
          <motion.div
            key={i}
            className="absolute w-1 h-1 bg-blue-400/40 rounded-full"
            style={{
              left: particle.left,
              top: particle.top
            }}
            animate={{
              y: [-30, 30, -30],
              x: [-10, 10, -10],
              opacity: [0.2, 0.8, 0.2]
            }}
            transition={{
              duration: particle.duration,
              repeat: Infinity,
              delay: particle.delay
            }}
          />
        ))}
      </div>

      <div className="relative z-10 text-center">
        <motion.div
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          className="mb-8"
        >
          <motion.div
            animate={{
              rotate: [0, 360]
            }}
            transition={{
              duration: 3,
              repeat: Infinity,
              ease: 'linear'
            }}
            className="relative inline-block"
          >
            <div className="w-20 h-20 bg-gradient-to-r from-blue-500 to-purple-500 rounded-2xl flex items-center justify-center mb-4 mx-auto">
              <Bot className="w-10 h-10 text-white" />
            </div>

            <motion.div
              className="absolute top-0 left-1/2 transform -translate-x-1/2 -translate-y-2"
              animate={{ rotate: [0, -360] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
            >
              <div className="w-3 h-3 bg-blue-400 rounded-full" />
            </motion.div>

            <motion.div
              className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-2"
              animate={{ rotate: [0, -360] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'linear', delay: 1.5 }}
            >
              <div className="w-2 h-2 bg-purple-400 rounded-full" />
            </motion.div>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.3 }}
          className="mb-6"
        >
          <h1 className="text-2xl md:text-3xl font-bold bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
            {siteName}
          </h1>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.5 }}
          className="mb-8"
        >
          <div className="w-64 h-2 bg-slate-700/50 rounded-full mx-auto mb-4 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full"
              animate={{
                x: ['-100%', '100%'],
              }}
              transition={{
                duration: 2,
                repeat: Infinity,
                ease: 'easeInOut'
              }}
            />
          </div>

          <div className="flex justify-center space-x-2">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                className="w-2 h-2 bg-blue-400 rounded-full"
                animate={{
                  scale: [1, 1.5, 1],
                  opacity: [0.5, 1, 0.5],
                }}
                transition={{
                  duration: 1.5,
                  repeat: Infinity,
                  delay: i * 0.2,
                }}
              />
            ))}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.7 }}
        >
          <motion.p
            className="text-slate-300 text-lg font-medium"
            animate={{
              opacity: [0.7, 1, 0.7],
            }}
            transition={{
              duration: 2,
              repeat: Infinity,
            }}
          >
            Memuat...
          </motion.p>
          <p className="text-slate-500 text-sm mt-2">
            Menyiapkan pengalaman terbaik untuk Anda
          </p>
        </motion.div>

        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 1 }}
          className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-4 max-w-md mx-auto"
        >
          {FEATURE_ITEMS.map((item, i) => (
            <motion.div
              key={i}
              className="flex flex-col items-center p-3 bg-slate-800/30 rounded-xl border border-slate-700/30"
              animate={{
                y: [0, -5, 0],
              }}
              transition={{
                duration: 2,
                repeat: Infinity,
                delay: i * 0.3,
              }}
            >
              <item.icon className="w-6 h-6 text-blue-400 mb-2" />
              <span className="text-slate-400 text-xs">{item.text}</span>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </div>
  )
}
