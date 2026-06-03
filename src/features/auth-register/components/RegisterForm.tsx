'use client'

import dynamic from 'next/dynamic'
import { motion } from 'framer-motion'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff, Lock, Mail, User, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { useRegisterMutation } from '@/features/auth-register'
import type { RegisterField, RegisterFormErrors } from '@/features/auth-register/types'

const TurnstileCaptcha = dynamic(
    () => import('@/components/TurnstileCaptcha').then((module) => ({ default: module.TurnstileCaptcha })),
    {
        ssr: false,
        loading: () => <div className="flex justify-center py-4 text-white/50">Loading captcha...</div>,
    },
)

const LOGIN_ROUTE = '/auth/login'
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REDIRECT_DELAY_MS = 3000

type RegisterFormData = {
    fullName: string
    email: string
    password: string
    confirmPassword: string
}

const INITIAL_FORM_DATA: RegisterFormData = {
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
}

const INITIAL_ERRORS: RegisterFormErrors = {
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
}

const validateEmail = (email: string): boolean => {
    return EMAIL_REGEX.test(email)
}

const buildValidationErrors = (formData: RegisterFormData): RegisterFormErrors => {
    const nextErrors: RegisterFormErrors = { ...INITIAL_ERRORS }

    if (!formData.fullName.trim()) {
        nextErrors.fullName = 'Nama lengkap harus diisi'
    } else if (formData.fullName.trim().length < 2) {
        nextErrors.fullName = 'Nama minimal 2 karakter'
    }

    if (!formData.email) {
        nextErrors.email = 'Email harus diisi'
    } else if (!validateEmail(formData.email)) {
        nextErrors.email = 'Format email tidak valid'
    }

    if (!formData.password) {
        nextErrors.password = 'Password harus diisi'
    } else if (formData.password.length < 6) {
        nextErrors.password = 'Password minimal 6 karakter'
    }

    if (!formData.confirmPassword) {
        nextErrors.confirmPassword = 'Konfirmasi password harus diisi'
    } else if (formData.password !== formData.confirmPassword) {
        nextErrors.confirmPassword = 'Password tidak cocok'
    }

    return nextErrors
}

const hasAnyError = (errors: RegisterFormErrors): boolean => {
    return Boolean(errors.fullName || errors.email || errors.password || errors.confirmPassword)
}

const getInputClassName = (hasError: boolean): string => {
    return `w-full bg-slate-700/30 backdrop-blur-sm border rounded-2xl pl-12 pr-12 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:border-transparent transition-all duration-300 ${hasError ? 'border-red-500/50 focus:ring-red-500/50' : 'border-slate-600/50 focus:ring-blue-500/50'
        }`
}

export function RegisterForm() {
    const router = useRouter()
    const registerMutation = useRegisterMutation()

    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const [captchaToken, setCaptchaToken] = useState<string | null>(null)
    const [formData, setFormData] = useState<RegisterFormData>(INITIAL_FORM_DATA)
    const [errors, setErrors] = useState<RegisterFormErrors>(INITIAL_ERRORS)

    const handleInputChange = (field: RegisterField, value: string) => {
        setFormData((previous) => ({
            ...previous,
            [field]: value,
        }))

        if (errors[field]) {
            setErrors((previous) => ({
                ...previous,
                [field]: '',
            }))
        }
    }

    const validateForm = (): boolean => {
        const nextErrors = buildValidationErrors(formData)
        setErrors(nextErrors)
        return !hasAnyError(nextErrors)
    }

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        if (!validateForm()) {
            return
        }

        if (!captchaToken) {
            toast.error('Silakan selesaikan verifikasi captcha')
            return
        }

        try {
            await registerMutation.mutateAsync({
                fullName: formData.fullName,
                email: formData.email,
                password: formData.password,
                confirmPassword: formData.confirmPassword,
                captchaToken,
            })

            toast.success('Registrasi Berhasil!', {
                description: 'Silakan cek email Anda untuk verifikasi akun.',
                duration: 8000,
            })

            setFormData(INITIAL_FORM_DATA)
            setCaptchaToken(null)

            window.setTimeout(() => {
                router.push(LOGIN_ROUTE)
            }, REDIRECT_DELAY_MS)
        } catch (error) {
            toast.error('Gagal Mendaftar', {
                description:
                    (error instanceof Error ? error.message : String(error)) ||
                    'Terjadi kesalahan sistem. Silakan coba lagi.',
            })
        }
    }

    const isLoading = registerMutation.isPending

    return (
        <div className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl">
            <div className="space-y-6">
                <div className="text-center">
                    <h2 className="text-2xl font-bold text-white mb-2">Create Your Account</h2>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label className="block text-white/80 text-sm font-medium mb-2">Nama Lengkap</label>
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                                <User className="w-5 h-5 text-white/40" />
                            </div>
                            <input
                                type="text"
                                value={formData.fullName}
                                onChange={(event) => handleInputChange('fullName', event.target.value)}
                                placeholder="John Doe"
                                className={getInputClassName(Boolean(errors.fullName)).replace('pr-12', 'pr-4')}
                            />
                        </div>
                        <p className="text-white/50 text-xs mt-2">Masukkan nama lengkap sesuai rekening bank Anda</p>
                        {errors.fullName && (
                            <motion.p
                                initial={{ opacity: 0, y: -10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="text-red-400 text-sm mt-2"
                            >
                                {errors.fullName}
                            </motion.p>
                        )}
                    </div>

                    <div>
                        <label className="block text-white/80 text-sm font-medium mb-2">Email</label>
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                                <Mail className="w-5 h-5 text-white/40" />
                            </div>
                            <input
                                type="email"
                                value={formData.email}
                                onChange={(event) => handleInputChange('email', event.target.value)}
                                placeholder="enter@email.com"
                                className={getInputClassName(Boolean(errors.email)).replace('pr-12', 'pr-4')}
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
                        <label className="block text-white/80 text-sm font-medium mb-2">Password</label>
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                                <Lock className="w-5 h-5 text-white/40" />
                            </div>
                            <input
                                type={showPassword ? 'text' : 'password'}
                                value={formData.password}
                                onChange={(event) => handleInputChange('password', event.target.value)}
                                placeholder="minimal 6 karakter"
                                className={getInputClassName(Boolean(errors.password))}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((previous) => !previous)}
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

                    <div>
                        <label className="block text-white/80 text-sm font-medium mb-2">Konfirmasi Password</label>
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                                <Lock className="w-5 h-5 text-white/40" />
                            </div>
                            <input
                                type={showConfirmPassword ? 'text' : 'password'}
                                value={formData.confirmPassword}
                                onChange={(event) => handleInputChange('confirmPassword', event.target.value)}
                                placeholder="ulangi password"
                                className={getInputClassName(Boolean(errors.confirmPassword))}
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirmPassword((previous) => !previous)}
                                className="absolute right-4 top-1/2 transform -translate-y-1/2 text-white/40 hover:text-white/70 transition-colors"
                            >
                                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>
                        {errors.confirmPassword && (
                            <motion.p
                                initial={{ opacity: 0, y: -10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="text-red-400 text-sm mt-2"
                            >
                                {errors.confirmPassword}
                            </motion.p>
                        )}
                    </div>

                    <div className="flex items-start gap-3">
                        <input
                            type="checkbox"
                            required
                            title="Setuju dengan syarat dan ketentuan"
                            className="w-4 h-4 mt-1 rounded border-white/20 bg-white/10 text-purple-500 focus:ring-purple-500/50 focus:ring-2"
                        />
                        <span className="text-white/70 text-sm">
                            Saya setuju dengan{' '}
                            <a
                                href="/terms"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-400 hover:text-blue-300 underline"
                            >
                                Syarat & Ketentuan
                            </a>
                            {' '}dan{' '}
                            <a
                                href="/privacy"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-400 hover:text-blue-300 underline"
                            >
                                Kebijakan Privasi
                            </a>
                        </span>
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
                                <UserPlus className="w-5 h-5" />
                                <span>Daftar Sekarang</span>
                            </>
                        )}
                    </motion.button>
                </form>
            </div>
        </div>
    )
}
