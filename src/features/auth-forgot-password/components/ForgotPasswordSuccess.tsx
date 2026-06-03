'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { ArrowLeft, Send } from 'lucide-react'

interface ForgotPasswordSuccessProps {
  email: string
  onResend: () => void
}

export function ForgotPasswordSuccess({ email, onResend }: ForgotPasswordSuccessProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl max-w-md w-full text-center"
    >
      <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
        <Send className="w-8 h-8 text-green-400" />
      </div>

      <h2 className="text-2xl font-bold text-white mb-4">Email Terkirim! </h2>

      <p className="text-white/70 mb-6">
        Kami telah mengirim link reset password ke <strong className="text-white">{email}</strong>. Silakan cek inbox email Anda dan ikuti
        instruksi untuk reset password.
      </p>

      <div className="space-y-4">
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
          <Link
            href="/auth/login"
            className="w-full bg-gradient-to-r from-blue-600 to-blue-600 hover:from-blue-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-2xl transition-all duration-300 flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-5 h-5" />
            Kembali ke Login
          </Link>
        </motion.div>

        <button
          type="button"
          onClick={onResend}
          className="w-full text-blue-400 hover:text-blue-300 font-medium transition-colors"
        >
          Kirim ulang email
        </button>
      </div>
    </motion.div>
  )
}
