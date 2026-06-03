'use client'

import { motion } from 'framer-motion'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'next/navigation'
import { Eye, EyeOff, Mail, Lock, LogIn } from 'lucide-react'
import { toast } from 'sonner'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useAutoTrialMutation, useCreateSuperAdminSessionMutation, useLoginMutation } from '@/features/auth-login'
import { LoginFormErrors } from '@/features/auth-login/types'
import { withAppBasePath } from '@/lib/url-utils'

const TurnstileCaptcha = dynamic(() => import('@/components/TurnstileCaptcha').then((mod) => ({ default: mod.TurnstileCaptcha })), {
  ssr: false,
  loading: () => <div className="flex justify-center py-4 text-white/50">Loading captcha...</div>
})

type LoginField = keyof LoginFormErrors

interface LoginFormData {
  email: string
  password: string
}

interface ActiveSuperAdmin {
  id: string
  email: string
  status: 'active'
}

const INITIAL_FORM_DATA: LoginFormData = {
  email: '',
  password: ''
}

const INITIAL_ERRORS: LoginFormErrors = {
  email: '',
  password: ''
}

const MIN_PASSWORD_LENGTH = 6
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const isValidEmail = (value: string) => EMAIL_REGEX.test(value)

const getLoginErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message || 'Login gagal. Silakan coba lagi.' : 'Login gagal. Silakan coba lagi.'

const buildValidationErrors = (formData: LoginFormData): LoginFormErrors => {
  const nextErrors: LoginFormErrors = {
    ...INITIAL_ERRORS
  }

  if (!formData.email) {
    nextErrors.email = 'Email harus diisi'
  } else if (!isValidEmail(formData.email)) {
    nextErrors.email = 'Format email tidak valid'
  }

  if (!formData.password) {
    nextErrors.password = 'Password harus diisi'
  } else if (formData.password.length < MIN_PASSWORD_LENGTH) {
    nextErrors.password = `Password minimal ${MIN_PASSWORD_LENGTH} karakter`
  }

  return nextErrors
}

const hasValidationError = (errors: LoginFormErrors) => Boolean(errors.email || errors.password)

const getRedirectPath = () => '/dashboard-selection'

const getUserRedirectPath = (redirectTo: string | null) => {
  const isSuperAdminPath = redirectTo?.startsWith('/super-admin') ?? false
  if (isSuperAdminPath) {
    return '/dashboard'
  }

  return redirectTo || '/dashboard'
}

export function LoginForm() {
  const searchParams = useSearchParams()
  const supabase = createClientComponentClient()
  const autoTrialMutation = useAutoTrialMutation()
  const createSessionMutation = useCreateSuperAdminSessionMutation()
  const loginMutation = useLoginMutation()

  const [showPassword, setShowPassword] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [formData, setFormData] = useState<LoginFormData>(INITIAL_FORM_DATA)
  const [errors, setErrors] = useState<LoginFormErrors>(INITIAL_ERRORS)

  const isLoading = loginMutation.isPending
  const isEmailVerified = useMemo(() => searchParams?.get('verified') === 'true', [searchParams])

  useEffect(() => {
    if (isEmailVerified) {
      toast.success('Email berhasil diverifikasi. Silakan login.')
    }
  }, [isEmailVerified])

  const handleInputChange = (field: LoginField, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value
    }))

    if (errors[field]) {
      setErrors((prev) => ({
        ...prev,
        [field]: ''
      }))
    }
  }

  const validateForm = () => {
    const nextErrors = buildValidationErrors(formData)
    setErrors(nextErrors)
    return !hasValidationError(nextErrors)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!validateForm()) return

    if (!captchaToken) {
      toast.error('Silakan selesaikan verifikasi captcha')
      return
    }

    try {
      const user = await loginMutation.mutateAsync({
        email: formData.email,
        password: formData.password,
        captchaToken
      })

      toast.success('Login berhasil!')

      try {
        await autoTrialMutation.mutateAsync()
      } catch {
      }

      const { data: superAdmin } = await supabase
        .from('super_admins')
        .select('id,status,email')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle<ActiveSuperAdmin>()

      const search = new URLSearchParams(window.location.search)
      const redirectTo = search.get('redirectedFrom') || search.get('returnUrl')

      if (superAdmin) {
        try {
          await createSessionMutation.mutateAsync({
            userId: user.id,
            email: superAdmin.email,
            superAdminId: superAdmin.id
          })
        } catch {
        }

        window.location.replace(withAppBasePath(getRedirectPath()))
        return
      }

      window.location.replace(withAppBasePath(getUserRedirectPath(redirectTo)))
    } catch (error) {
      toast.error(getLoginErrorMessage(error))
    }
  }

  return (
    <div className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl">
      <div className="space-y-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white mb-2">Login to Your Account</h2>
          <p className="text-white/70">Manage your digital store with ease</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-white/80 text-sm font-medium mb-2">
              Email
            </label>
            <div className="relative">
              <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                <Mail className="w-5 h-5 text-white/40" />
              </div>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => handleInputChange('email', e.target.value)}
                placeholder="enter@email.com"
                className={`w-full bg-slate-700/30 backdrop-blur-sm border rounded-2xl pl-12 pr-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:border-transparent transition-all duration-300 ${errors.email ? 'border-red-500/50 focus:ring-red-500/50' : 'border-slate-600/50 focus:ring-blue-500/50'
                  }`}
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

          <div>
            <label className="block text-white/80 text-sm font-medium mb-2">
              Password
            </label>
            <div className="relative">
              <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                <Lock className="w-5 h-5 text-white/40" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={formData.password}
                onChange={(e) => handleInputChange('password', e.target.value)}
                placeholder="masukkan password"
                className={`w-full bg-slate-700/30 backdrop-blur-sm border rounded-2xl pl-12 pr-12 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:border-transparent transition-all duration-300 ${errors.password ? 'border-red-500/50 focus:ring-red-500/50' : 'border-slate-600/50 focus:ring-blue-500/50'
                  }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-4 top-1/2 transform -translate-y-1/2 text-white/40 hover:text-white/70 transition-colors"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.password && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-400 text-sm mt-2"
              >
                {errors.password}
              </motion.p>
            )}
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4 rounded border-white/20 bg-white/10 text-purple-500 focus:ring-purple-500/50 focus:ring-2"
              />
              <span className="text-white/70 text-sm">Ingat saya</span>
            </label>

            <Link href="/auth/forgot-password" className="text-blue-400 hover:text-blue-300 text-sm font-medium transition-colors">
              Lupa password?
            </Link>
          </div>

          <TurnstileCaptcha onSuccess={setCaptchaToken} />

          <motion.button
            type="submit"
            disabled={isLoading}
            whileHover={{ scale: isLoading ? 1 : 1.02 }}
            whileTap={{ scale: isLoading ? 1 : 0.98 }}
            className={`w-full py-3 rounded-2xl font-semibold text-white transition-all duration-300 flex items-center justify-center gap-2 ${isLoading
              ? 'bg-slate-700/50 cursor-not-allowed'
              : 'bg-gradient-to-r from-blue-500 to-blue-600 hover:shadow-lg hover:shadow-blue-500/25'
              }`}
          >
            {isLoading ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <>
                <LogIn className="w-5 h-5" />
                <span>Login</span>
              </>
            )}
          </motion.button>
        </form>
      </div>
    </div>
  )
}
