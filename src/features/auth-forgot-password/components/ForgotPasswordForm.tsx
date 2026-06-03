'use client'

import { motion } from 'framer-motion'
import { useState, type FormEvent } from 'react'
import { Mail, ArrowLeft, Send } from 'lucide-react'
import { toast } from 'sonner'
import Link from 'next/link'
import { useForgotPasswordMutation } from '../hooks/useForgotPasswordMutation'
import { ForgotPasswordSuccess } from './ForgotPasswordSuccess'
import type { ForgotPasswordFormErrors } from '../types'
import { validateEmail as validateEmailFormat, sendPasswordResetEmail } from '@/lib/password-reset-utils'

const INITIAL_EMAIL = ''
const INITIAL_ERRORS: ForgotPasswordFormErrors = { email: '' }
const RESET_EMAIL_SENT_MESSAGE = 'Email reset password telah dikirim! Silakan cek inbox Anda.'
const DEFAULT_ERROR_MESSAGE = 'Terjadi kesalahan. Silakan coba lagi.'

const buildValidationErrors = (email: string): ForgotPasswordFormErrors => {
  const trimmedEmail = email.trim()

  if (!trimmedEmail) {
    return { email: 'Email harus diisi' }
  }

  if (!validateEmailFormat(trimmedEmail)) {
    return { email: 'Format email tidak valid' }
  }

  return { ...INITIAL_ERRORS }
}

const toErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return DEFAULT_ERROR_MESSAGE
}

const hasEmailError = (errors: ForgotPasswordFormErrors) => Boolean(errors.email)

export function ForgotPasswordForm() {
  const forgotPasswordMutation = useForgotPasswordMutation()
  const [email, setEmail] = useState(INITIAL_EMAIL)
  const [isEmailSent, setIsEmailSent] = useState(false)
  const [errors, setErrors] = useState<ForgotPasswordFormErrors>(INITIAL_ERRORS)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const nextErrors = buildValidationErrors(email)
    setErrors(nextErrors)

    if (hasEmailError(nextErrors)) return

    try {
      await forgotPasswordMutation.mutateAsync({ email: email.trim() })
      setIsEmailSent(true)
      toast.success(RESET_EMAIL_SENT_MESSAGE)
    } catch (error) {
      try {
        const fallback = await sendPasswordResetEmail(email.trim())
        if (fallback.success) {
          setIsEmailSent(true)
          toast.success(fallback.message || RESET_EMAIL_SENT_MESSAGE)
          return
        }
      } catch {
      }

      toast.error(toErrorMessage(error))
    }
  }

  const handleResendEmail = () => {
    setIsEmailSent(false)
    setEmail(INITIAL_EMAIL)
    setErrors(INITIAL_ERRORS)
  }

  const handleEmailChange = (value: string) => {
    setEmail(value)
    if (errors.email) {
      setErrors(INITIAL_ERRORS)
    }
  }

  if (isEmailSent) {
    return <ForgotPasswordSuccess email={email} onResend={handleResendEmail} />
  }

  const isLoading = forgotPasswordMutation.isPending

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl max-w-md w-full"
    >
      <div className="text-center mb-8">
        <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
          <Mail className="w-8 h-8 text-blue-400" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Lupa Password? </h2>
        <p className="text-white/70">
          Masukkan email Anda dan kami akan mengirim link untuk reset password
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label className="block text-white/80 text-sm font-medium mb-2">
            Email Address
          </label>
          <div className="relative">
            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
              <Mail className="w-5 h-5 text-white/40" />
            </div>
            <input
              type="email"
              value={email}
              onChange={(event) => handleEmailChange(event.target.value)}
              placeholder="enter@email.com"
              className={`w-full bg-slate-700/30 backdrop-blur-sm border rounded-2xl pl-12 pr-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:border-transparent transition-all duration-300 ${errors.email
                  ? 'border-red-500/50 focus:ring-red-500/50'
                  : 'border-slate-600/50 focus:ring-blue-500/50'
                }`}
              required
            />
          </div>
          {errors.email && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-red-400 text-sm mt-2"
            >
              {errors.email}
            </motion.p>
          )}
        </div>

        <motion.button
          whileHover={{ scale: isLoading ? 1 : 1.02 }}
          whileTap={{ scale: isLoading ? 1 : 0.98 }}
          type="submit"
          disabled={isLoading}
          className={`w-full text-white font-semibold py-3 px-6 rounded-2xl transition-all duration-300 flex items-center justify-center gap-2 ${isLoading
              ? 'bg-slate-700/50 cursor-not-allowed'
              : 'bg-gradient-to-r from-blue-600 to-blue-600 hover:from-blue-700 hover:to-blue-700'
            }`}
        >
          {isLoading ? (
            <>
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Mengirim Email...
            </>
          ) : (
            <>
              <Send className="w-5 h-5" />
              Kirim Reset Link
            </>
          )}
        </motion.button>
      </form>

      <div className="mt-8 text-center">
        <motion.div whileHover={{ scale: 1.02 }}>
          <Link
            href="/auth/login"
            className="text-blue-400 hover:text-blue-300 font-medium transition-colors flex items-center justify-center gap-2 mx-auto"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Login
          </Link>
        </motion.div>
      </div>
    </motion.div>
  )
}
