'use client'

import { use, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowLeft, CheckCircle, ExternalLink, LogIn, Send } from 'lucide-react'
import { generateOtp, getStorefrontData, verifyOtp } from '@/features/store/api/storefrontApi'

type LoginStep = 'telegram_id' | 'otp'

interface BotInfo {
    name: string
    username: string
    telegram_link: string
}

interface RequestErrorShape {
    response?: {
        data?: {
            error?: string
            message?: string
        }
    }
    message?: string
}

const DEFAULT_OTP_EXPIRES_IN_SECONDS = 600
const LOGIN_STATUS_CACHE_KEY_PREFIX = 'storefront_login_status_'
const GENERIC_ERROR_MESSAGE = 'Terjadi kesalahan. Silakan coba lagi.'

function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
}

function getErrorMessage(error: unknown, fallback = GENERIC_ERROR_MESSAGE): string {
    const parsed = error as RequestErrorShape
    return parsed.response?.data?.error || parsed.response?.data?.message || parsed.message || fallback
}

export default function StorefrontLoginPage({ params }: { params: Promise<{ slug: string }> }) {
    const resolvedParams = use(params)
    const router = useRouter()

    const [step, setStep] = useState<LoginStep>('telegram_id')
    const [telegramId, setTelegramId] = useState('')
    const [otpCode, setOtpCode] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | ReactNode | null>(null)
    const [success, setSuccess] = useState<string | null>(null)
    const [botInfo, setBotInfo] = useState<BotInfo | null>(null)
    const [customerName, setCustomerName] = useState('')
    const [otpExpiresIn, setOtpExpiresIn] = useState(0)

    const hasTelegramId = useMemo(() => Boolean(telegramId.trim()), [telegramId])
    const isOtpValid = useMemo(() => otpCode.length === 6, [otpCode])

    const fetchBotInfo = useCallback(async () => {
        try {
            const result = await getStorefrontData(resolvedParams.slug)
            if (!result.success || !result.bot) {
                return
            }

            setBotInfo({
                name: result.bot.name,
                username: result.bot.username,
                telegram_link: result.bot.telegram_link
            })
        } catch {
            setBotInfo(null)
        }
    }, [resolvedParams.slug])

    useEffect(() => {
        void fetchBotInfo()
    }, [fetchBotInfo])

    useEffect(() => {
        if (otpExpiresIn <= 0) {
            return
        }

        const timer = setInterval(() => {
            setOtpExpiresIn((current) => current - 1)
        }, 1000)

        return () => clearInterval(timer)
    }, [otpExpiresIn])

    const handleRequestOTP = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        if (!telegramId.trim()) {
            setError('Masukkan Telegram ID Anda')
            return
        }

        setLoading(true)
        setError(null)
        setSuccess(null)

        try {
            const result = await generateOtp(telegramId, resolvedParams.slug)
            if (!result.success) {
                if (result.bot_username && result.bot_link) {
                    setError(
                        <div>
                            <p className="mb-2">{result.message || result.error}</p>
                            <a
                                href={result.bot_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center space-x-2 text-blue-400 hover:text-blue-300 underline"
                            >
                                <span>Mulai chat dengan @{result.bot_username}</span>
                                <ExternalLink className="w-4 h-4" />
                            </a>
                        </div>
                    )
                    return
                }

                setError(result.error || 'Gagal mengirim OTP')
                return
            }

            setSuccess('Kode OTP telah dikirim ke Telegram Anda!')
            setCustomerName(result.customer_name || '')
            setOtpExpiresIn(result.expires_in || DEFAULT_OTP_EXPIRES_IN_SECONDS)
            setStep('otp')
        } catch (requestError) {
            setError(getErrorMessage(requestError))
        } finally {
            setLoading(false)
        }
    }

    const handleVerifyOTP = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        if (!otpCode.trim() || otpCode.length !== 6) {
            setError('Masukkan kode OTP 6 digit')
            return
        }

        setLoading(true)
        setError(null)

        try {
            const result = await verifyOtp(telegramId, resolvedParams.slug, otpCode)
            if (!result.success) {
                setError(result.error || 'Kode OTP tidak valid')
                return
            }

            setSuccess('Login berhasil! Mengalihkan...')
            sessionStorage.removeItem(`${LOGIN_STATUS_CACHE_KEY_PREFIX}${resolvedParams.slug}`)

            setTimeout(() => {
                router.push(result.redirect_url || `/store/${resolvedParams.slug}/orders`)
            }, 1000)
        } catch (verifyError) {
            setError(getErrorMessage(verifyError))
        } finally {
            setLoading(false)
        }
    }

    const resetToRequestOtp = () => {
        setStep('telegram_id')
        setOtpCode('')
        setError(null)
        setSuccess(null)
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
            <div className="max-w-md w-full">
                <Link
                    href={`/store/${resolvedParams.slug}`}
                    className="inline-flex items-center space-x-2 text-slate-400 hover:text-white mb-6 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Kembali ke Toko</span>
                </Link>

                <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8">
                    <div className="text-center mb-8">
                        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mx-auto mb-4">
                            <LogIn className="w-8 h-8 text-white" />
                        </div>
                        <h1 className="text-2xl font-bold text-white mb-2">
                            {step === 'telegram_id' ? 'Masuk dengan Telegram ID' : 'Verifikasi OTP'}
                        </h1>
                        {botInfo && <p className="text-slate-400 text-sm">{botInfo.name}</p>}
                    </div>

                    {error && (
                        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg flex items-start space-x-3">
                            <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                            <div className="text-sm text-red-400">{error}</div>
                        </div>
                    )}

                    {success && (
                        <div className="mb-6 p-4 bg-green-500/10 border border-green-500/50 rounded-lg flex items-start space-x-3">
                            <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" />
                            <div className="text-sm text-green-400">{success}</div>
                        </div>
                    )}

                    {step === 'telegram_id' && (
                        <form onSubmit={handleRequestOTP}>
                            <div className="mb-6">
                                <label htmlFor="telegram_id" className="block text-sm font-medium text-slate-300 mb-2">
                                    Telegram ID
                                </label>
                                <input
                                    type="text"
                                    id="telegram_id"
                                    value={telegramId}
                                    onChange={(event) => setTelegramId(event.target.value)}
                                    placeholder="Contoh: 123456789"
                                    className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                    disabled={loading}
                                    autoFocus
                                />
                            </div>

                            <div className="mb-6 p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                                <p className="text-sm font-medium text-blue-400 mb-2">Belum Tahu ID Telegram?</p>
                                <p className="text-xs text-slate-400 mb-3">Untuk mendapatkan ID Telegram kamu, buka bot berikut:</p>
                                {botInfo && (
                                    <a
                                        href={botInfo.telegram_link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center space-x-2 text-blue-400 hover:text-blue-300 text-sm font-medium"
                                    >
                                        <span>@{botInfo.username}</span>
                                        <ExternalLink className="w-4 h-4" />
                                    </a>
                                )}
                                <p className="text-xs text-slate-400 mt-3">
                                    Ketik <code className="px-1.5 py-0.5 bg-slate-700 rounded text-blue-400">/start</code>, klik tombol <strong>Informasi</strong>, lalu salin ID Telegram kamu.
                                </p>
                            </div>

                            <button
                                type="submit"
                                disabled={loading || !hasTelegramId}
                                className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-medium flex items-center justify-center space-x-2"
                            >
                                {loading ? (
                                    <>
                                        <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white"></div>
                                        <span>Mengirim...</span>
                                    </>
                                ) : (
                                    <>
                                        <Send className="w-5 h-5" />
                                        <span>Kirim Kode OTP</span>
                                    </>
                                )}
                            </button>
                        </form>
                    )}

                    {step === 'otp' && (
                        <form onSubmit={handleVerifyOTP}>
                            {customerName && (
                                <div className="mb-4 text-center">
                                    <p className="text-slate-400 text-sm">
                                        Hai, <span className="text-white font-medium">{customerName}</span>!
                                    </p>
                                </div>
                            )}

                            <div className="mb-6">
                                <label htmlFor="otp_code" className="block text-sm font-medium text-slate-300 mb-2">
                                    Kode OTP
                                </label>
                                <input
                                    type="text"
                                    id="otp_code"
                                    value={otpCode}
                                    onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                                    placeholder="000000"
                                    maxLength={6}
                                    className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white text-center text-2xl font-mono tracking-widest placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                    disabled={loading}
                                    autoFocus
                                />
                            </div>

                            {otpExpiresIn > 0 && (
                                <div className="mb-4 text-center">
                                    <p className="text-sm text-slate-400">
                                        Kode berlaku selama: <span className="text-blue-400 font-mono font-bold">{formatTime(otpExpiresIn)}</span>
                                    </p>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading || !isOtpValid}
                                className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-medium flex items-center justify-center space-x-2 mb-4"
                            >
                                {loading ? (
                                    <>
                                        <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white"></div>
                                        <span>Memverifikasi...</span>
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle className="w-5 h-5" />
                                        <span>Verifikasi & Masuk</span>
                                    </>
                                )}
                            </button>

                            <button
                                type="button"
                                onClick={resetToRequestOtp}
                                className="w-full px-6 py-2 text-slate-400 hover:text-white transition-colors text-sm"
                            >
                                Kirim Ulang Kode OTP
                            </button>
                        </form>
                    )}
                </div>

                <div className="mt-6 text-center">
                    <p className="text-slate-500 text-xs">Dengan masuk, Anda menyetujui untuk menerima notifikasi dari bot ini</p>
                </div>
            </div>
        </div>
    )
}
