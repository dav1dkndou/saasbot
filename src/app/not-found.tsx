'use client'

import { motion } from 'framer-motion'
import { Home, ArrowLeft, Search, Bot, Zap, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { usePublicSystemSettings } from '@/features/system-setting'
import { SimpleLoginButton } from '@/components/SmartLoginButton'
import { useMemo, useState, useEffect } from 'react'

const PARTICLE_PRESETS = [
  { left: '14%', top: '22%', duration: 3.1, delay: 0.2 },
  { left: '29%', top: '70%', duration: 4.2, delay: 0.4 },
  { left: '45%', top: '35%', duration: 3.7, delay: 0.6 },
  { left: '63%', top: '58%', duration: 4.4, delay: 0.9 },
  { left: '78%', top: '24%', duration: 3.6, delay: 1.1 },
  { left: '90%', top: '64%', duration: 4.1, delay: 1.4 }
]

export default function NotFound() {
  const router = useRouter()
  const { getSetting } = usePublicSystemSettings()
  const [mounted, setMounted] = useState(false)
  const siteName = useMemo(() => getSetting('site_name', 'RuncubesApps'), [getSetting])

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleGoBack = () => {
    if (window.history.length > 1) {
      router.back()
    } else {
      router.push('/')
    }
  }

  if (!mounted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 flex items-center justify-center">
        <RefreshCw className="w-8 h-8 text-blue-400 animate-spin" />
      </div>
    )
  }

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
            className="absolute w-2 h-2 bg-blue-400/30 rounded-full"
            style={{
              left: particle.left,
              top: particle.top
            }}
            animate={{
              y: [-20, 20, -20],
              opacity: [0.3, 0.8, 0.3]
            }}
            transition={{
              duration: particle.duration,
              repeat: Infinity,
              delay: particle.delay
            }}
          />
        ))}
      </div>

      <div className="relative z-10 text-center max-w-2xl mx-auto">
        <motion.div
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          className="mb-8"
        >
          <div className="relative">
            <motion.h1
              className="text-8xl md:text-9xl font-bold bg-gradient-to-r from-blue-400 via-purple-400 to-blue-300 bg-clip-text text-transparent mb-4"
              animate={{
                backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'],
              }}
              transition={{
                duration: 3,
                repeat: Infinity,
                ease: 'linear'
              }}
              style={{
                backgroundSize: '200% 200%'
              }}
            >
              404
            </motion.h1>

            <motion.div
              className="absolute inset-0 text-8xl md:text-9xl font-bold text-red-400/20"
              animate={{
                x: [0, -2, 2, 0],
                opacity: [0, 0.5, 0],
              }}
              transition={{
                duration: 0.2,
                repeat: Infinity,
                repeatDelay: 3,
              }}
            >
              404
            </motion.div>
          </div>
        </motion.div>

        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.3 }}
          className="mb-8"
        >
          <h2 className="text-2xl md:text-3xl font-bold text-white mb-4">
            Oops! Halaman Tidak Ditemukan
          </h2>
          <p className="text-lg text-slate-300 mb-2">
            Halaman yang Anda cari mungkin telah dipindahkan, dihapus, atau tidak pernah ada.
          </p>
          <p className="text-slate-400">
            Jangan khawatir, mari kita bawa Anda kembali ke jalur yang benar!
          </p>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.5 }}
          className="mb-8"
        >
          <motion.div
            animate={{
              rotate: [0, 5, -5, 0],
              y: [0, -5, 0]
            }}
            transition={{
              duration: 2,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
            className="inline-block"
          >
            <div className="relative">
              <Bot className="w-16 h-16 text-blue-400 mx-auto" />
              <motion.div
                className="absolute -top-2 -right-2 w-4 h-4 bg-red-400 rounded-full"
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
              />
            </div>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.7 }}
          className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-8"
        >
          <motion.div whileHover={{ scale: 1.05, y: -2 }} whileTap={{ scale: 0.95 }}>
            <Link
              href="/"
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl font-semibold hover:shadow-lg hover:shadow-blue-500/25 transition-all duration-300 hover:from-blue-400 hover:to-blue-500"
            >
              <Home className="w-5 h-5" />
              Kembali ke Beranda
            </Link>
          </motion.div>

          <motion.button
            onClick={handleGoBack}
            whileHover={{ scale: 1.05, y: -2 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 px-6 py-3 bg-slate-700/50 text-white rounded-xl font-semibold border border-slate-600/50 hover:bg-slate-600/50 hover:border-slate-500/50 transition-all duration-300"
          >
            <ArrowLeft className="w-5 h-5" />
            Kembali
          </motion.button>
        </motion.div>

        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.9 }}
          className="border-t border-slate-700/50 pt-8"
        >
          <p className="text-slate-400 mb-4 text-sm">Atau coba halaman populer kami:</p>
          <div className="flex flex-wrap justify-center gap-3">
            <SimpleLoginButton className="inline-flex items-center gap-1 px-4 py-2 bg-slate-800/50 text-slate-300 rounded-lg hover:bg-slate-700/50 hover:text-white transition-all duration-200 text-sm">
              <Zap className="w-4 h-4" />
              Login
            </SimpleLoginButton>
            <Link href="/auth/register">
              <motion.span
                whileHover={{ scale: 1.05 }}
                className="inline-flex items-center gap-1 px-4 py-2 bg-slate-800/50 text-slate-300 rounded-lg hover:bg-slate-700/50 hover:text-white transition-all duration-200 text-sm"
              >
                <Bot className="w-4 h-4" />
                Daftar
              </motion.span>
            </Link>
            <Link href="/#features">
              <motion.span
                whileHover={{ scale: 1.05 }}
                className="inline-flex items-center gap-1 px-4 py-2 bg-slate-800/50 text-slate-300 rounded-lg hover:bg-slate-700/50 hover:text-white transition-all duration-200 text-sm"
              >
                <Search className="w-4 h-4" />
                Fitur
              </motion.span>
            </Link>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 1.1 }}
          className="mt-12 text-center"
        >
          <p className="text-slate-500 text-sm">
            Powered by{' '}
            <span className="text-blue-400 font-semibold">
              {siteName}
            </span>
          </p>
        </motion.div>
      </div>
    </div>
  )
}
