'use client'

import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Server, AlertTriangle, RefreshCw, Home, Mail } from 'lucide-react'
import Link from 'next/link'
import { usePublicSystemSettings } from '@/features/system-setting'

const PARTICLE_PRESETS = [
  { left: '12%', top: '18%', duration: 3.2, delay: 0.1 },
  { left: '28%', top: '72%', duration: 4.1, delay: 0.4 },
  { left: '46%', top: '34%', duration: 3.7, delay: 0.7 },
  { left: '71%', top: '58%', duration: 4.4, delay: 1.0 },
  { left: '86%', top: '24%', duration: 3.5, delay: 1.3 }
]

export default function ServerError() {
  const { getSetting } = usePublicSystemSettings()
  const supportEmail = useMemo(() => getSetting('footer_contact_email', 'support@runcubesapps.id'), [getSetting])
  const siteName = useMemo(() => getSetting('site_name', 'RuncubesApps'), [getSetting])

  const handleRefresh = () => {
    window.location.reload()
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-red-900/20 to-slate-900 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-red-500/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-orange-500/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-red-400/5 rounded-full blur-3xl animate-pulse" />
      </div>

      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {PARTICLE_PRESETS.map((particle, i) => (
          <motion.div
            key={i}
            className="absolute w-2 h-2 bg-red-400/30 rounded-full"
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
              className="text-8xl md:text-9xl font-bold bg-gradient-to-r from-red-400 via-orange-400 to-red-300 bg-clip-text text-transparent mb-4"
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
              500
            </motion.h1>

            <motion.div
              className="absolute inset-0 text-8xl md:text-9xl font-bold text-red-600/20"
              animate={{
                x: [0, -2, 2, 0],
                opacity: [0, 0.5, 0],
              }}
              transition={{
                duration: 0.2,
                repeat: Infinity,
                repeatDelay: 4,
              }}
            >
              500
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
            Server Mengalami Masalah
          </h2>
          <p className="text-lg text-slate-300 mb-2">
            Maaf, server kami sedang mengalami gangguan teknis.
          </p>
          <p className="text-slate-400">
            Tim teknis kami telah diberitahu dan sedang bekerja untuk memperbaikinya.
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
              rotate: [0, 2, -2, 0],
              y: [0, -3, 0]
            }}
            transition={{
              duration: 2,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
            className="inline-block"
          >
            <div className="relative">
              <Server className="w-16 h-16 text-red-400 mx-auto" />
              <motion.div
                className="absolute -top-2 -right-2 w-4 h-4 bg-orange-400 rounded-full flex items-center justify-center"
                animate={{ scale: [1, 1.3, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
              >
                <AlertTriangle className="w-2 h-2 text-white" />
              </motion.div>

              <div className="absolute -bottom-1 left-1/2 transform -translate-x-1/2 flex space-x-1">
                <motion.div
                  className="w-1 h-1 bg-red-400 rounded-full"
                  animate={{ opacity: [1, 0.3, 1] }}
                  transition={{ duration: 1, repeat: Infinity }}
                />
                <motion.div
                  className="w-1 h-1 bg-orange-400 rounded-full"
                  animate={{ opacity: [1, 0.3, 1] }}
                  transition={{ duration: 1, repeat: Infinity, delay: 0.3 }}
                />
                <motion.div
                  className="w-1 h-1 bg-red-400 rounded-full"
                  animate={{ opacity: [1, 0.3, 1] }}
                  transition={{ duration: 1, repeat: Infinity, delay: 0.6 }}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.7 }}
          className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-8"
        >
          <motion.button
            onClick={handleRefresh}
            whileHover={{ scale: 1.05, y: -2 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-red-500 to-red-600 text-white rounded-xl font-semibold hover:shadow-lg hover:shadow-red-500/25 transition-all duration-300 hover:from-red-400 hover:to-red-500"
          >
            <RefreshCw className="w-5 h-5" />
            Muat Ulang
          </motion.button>

          <motion.div whileHover={{ scale: 1.05, y: -2 }} whileTap={{ scale: 0.95 }}>
            <Link
              href="/"
              className="flex items-center gap-2 px-6 py-3 bg-slate-700/50 text-white rounded-xl font-semibold border border-slate-600/50 hover:bg-slate-600/50 hover:border-slate-500/50 transition-all duration-300"
            >
              <Home className="w-5 h-5" />
              Kembali ke Beranda
            </Link>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.9 }}
          className="border-t border-slate-700/50 pt-8"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="p-4 bg-slate-800/30 rounded-xl border border-slate-700/30">
              <h4 className="text-white font-semibold mb-1">Status Server</h4>
              <p className="text-red-400 text-sm">Mengalami Gangguan</p>
            </div>
            <div className="p-4 bg-slate-800/30 rounded-xl border border-slate-700/30">
              <h4 className="text-white font-semibold mb-1">Estimasi Perbaikan</h4>
              <p className="text-orange-400 text-sm">Sedang Diperbaiki</p>
            </div>
            <div className="p-4 bg-slate-800/30 rounded-xl border border-slate-700/30">
              <h4 className="text-white font-semibold mb-1">Tim Support</h4>
              <p className="text-blue-400 text-sm">Siaga 24/7</p>
            </div>
          </div>

          <p className="text-slate-400 text-sm mb-4">
            Jika masalah berlanjut, silakan hubungi tim support kami:
          </p>

          <motion.a
            href={`mailto:${supportEmail}`}
            whileHover={{ scale: 1.05 }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-500/20 text-blue-300 rounded-lg border border-blue-500/30 hover:bg-blue-500/30 hover:border-blue-500/50 transition-all duration-200"
          >
            <Mail className="w-4 h-4" />
            {supportEmail}
          </motion.a>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 1.1 }}
          className="mt-8 text-center"
        >
          <p className="text-slate-500 text-sm">
            {siteName} - Kami akan segera kembali
          </p>
        </motion.div>
      </div>
    </div>
  )
}
