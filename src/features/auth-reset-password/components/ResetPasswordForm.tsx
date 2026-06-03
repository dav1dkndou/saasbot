'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle, Eye, EyeOff, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { useResetPasswordMutation } from '../hooks/useResetPasswordMutation'
import type { ResetPasswordFormErrors } from '../types'
import { checkResetSession, validatePassword } from '@/lib/password-reset-utils'

const LOGIN_ROUTE = '/auth/login'
const FORGOT_PASSWORD_ROUTE = '/auth/forgot-password'
const REDIRECT_AFTER_SUCCESS_MS = 3000

const INITIAL_FORM_ERRORS: ResetPasswordFormErrors = {
    password: '',
    confirmPassword: '',
}

const getPasswordValidationError = (value: string): string => {
    const result = validatePassword(value)
    if (result.valid) {
        return ''
    }

    return result.errors[0] || 'Password tidak valid'
}

const buildFormErrors = (password: string, confirmPassword: string): ResetPasswordFormErrors => {
    return {
        password: getPasswordValidationError(password),
        confirmPassword: password !== confirmPassword ? 'Password tidak cocok' : '',
    }
}

export function ResetPasswordForm() {
    const router = useRouter()
    const resetPasswordMutation = useResetPasswordMutation()

    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const [isSuccess, setIsSuccess] = useState(false)
    const [errors, setErrors] = useState<ResetPasswordFormErrors>(INITIAL_FORM_ERRORS)

    useEffect(() => {
        const validateSession = async () => {
            const result = await checkResetSession()
            if (result.hasSession) {
                return
            }

            toast.error('Link reset password tidak valid atau sudah kedaluwarsa')
            router.push(FORGOT_PASSWORD_ROUTE)
        }

        validateSession()
    }, [router])

    const validateForm = (): boolean => {
        const nextErrors = buildFormErrors(password, confirmPassword)
        setErrors(nextErrors)

        return !nextErrors.password && !nextErrors.confirmPassword
    }

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        if (!validateForm()) {
            return
        }

        try {
            const result = await resetPasswordMutation.mutateAsync({ password })
            if (!result.success) {
                toast.error(result.error || 'Gagal mengubah password')
                return
            }

            setIsSuccess(true)
            toast.success('Password berhasil diubah!')

            window.setTimeout(() => {
                router.push(LOGIN_ROUTE)
            }, REDIRECT_AFTER_SUCCESS_MS)
        } catch {
            toast.error('Terjadi kesalahan. Silakan coba lagi.')
        }
    }

    const isLoading = resetPasswordMutation.isPending

    if (isSuccess) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-black-900 to-slate-900 flex items-center justify-center p-4">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl max-w-md w-full text-center"
                >
                    <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                        <CheckCircle className="w-8 h-8 text-green-400" />
                    </div>

                    <h2 className="text-2xl font-bold text-white mb-4">Password Berhasil Diubah!</h2>

                    <p className="text-white/70 mb-6">
                        Password Anda telah berhasil diperbarui. Anda akan diarahkan ke halaman login dalam beberapa detik.
                    </p>

                    <Link href={LOGIN_ROUTE}>
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className="w-full bg-gradient-to-r from-blue-600 to-blue-600 hover:from-blue-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-2xl transition-all duration-300"
                        >
                            Login Sekarang
                        </motion.button>
                    </Link>
                </motion.div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-black-900 to-slate-900 flex items-center justify-center p-4">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-8 shadow-2xl max-w-md w-full"
            >
                <div className="text-center mb-8">
                    <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Lock className="w-8 h-8 text-blue-400" />
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-2">Reset Password</h2>
                    <p className="text-white/70">Masukkan password baru untuk akun Anda</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label className="block text-white/80 text-sm font-medium mb-2">Password Baru</label>
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                                <Lock className="w-5 h-5 text-white/40" />
                            </div>
                            <input
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="minimal 6 karakter"
                                className={`w-full bg-slate-700/30 backdrop-blur-sm border rounded-2xl pl-12 pr-12 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:border-transparent transition-all duration-300 ${errors.password
                                        ? 'border-red-500/50 focus:ring-red-500/50'
                                        : 'border-slate-600/50 focus:ring-blue-500/50'
                                    }`}
                                required
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((previous) => !previous)}
                                className="absolute right-4 top-1/2 transform -translate-y-1/2 text-white/40 hover:text-white/60 transition-colors"
                            >
                                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>
                        {errors.password && <p className="text-red-400 text-sm mt-1">{errors.password}</p>}
                    </div>

                    <div>
                        <label className="block text-white/80 text-sm font-medium mb-2">Konfirmasi Password</label>
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                                <Lock className="w-5 h-5 text-white/40" />
                            </div>
                            <input
                                type={showConfirmPassword ? 'text' : 'password'}
                                value={confirmPassword}
                                onChange={(event) => setConfirmPassword(event.target.value)}
                                placeholder="ulangi password baru"
                                className={`w-full bg-slate-700/30 backdrop-blur-sm border rounded-2xl pl-12 pr-12 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:border-transparent transition-all duration-300 ${errors.confirmPassword
                                        ? 'border-red-500/50 focus:ring-red-500/50'
                                        : 'border-slate-600/50 focus:ring-blue-500/50'
                                    }`}
                                required
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirmPassword((previous) => !previous)}
                                className="absolute right-4 top-1/2 transform -translate-y-1/2 text-white/40 hover:text-white/60 transition-colors"
                            >
                                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>
                        {errors.confirmPassword && <p className="text-red-400 text-sm mt-1">{errors.confirmPassword}</p>}
                    </div>

                    <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        type="submit"
                        disabled={isLoading}
                        className="w-full bg-gradient-to-r from-blue-600 to-blue-600 hover:from-blue-700 hover:to-blue-700 disabled:from-gray-600 disabled:to-gray-700 text-white font-semibold py-3 px-6 rounded-2xl transition-all duration-300 flex items-center justify-center gap-2"
                    >
                        {isLoading ? (
                            <>
                                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Mengubah Password...
                            </>
                        ) : (
                            <>
                                <Lock className="w-5 h-5" />
                                Update Password
                            </>
                        )}
                    </motion.button>
                </form>

                <div className="mt-8 text-center">
                    <Link href={LOGIN_ROUTE}>
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            className="text-blue-400 hover:text-blue-300 font-medium transition-colors"
                        >
                            Kembali ke Login
                        </motion.button>
                    </Link>
                </div>
            </motion.div>
        </div>
    )
}
