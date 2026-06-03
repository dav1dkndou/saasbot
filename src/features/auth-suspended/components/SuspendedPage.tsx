'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { SuspendedState, SuspendedStatus } from '../types'

const INITIAL_SUSPENDED_STATE: SuspendedState = {
    isLoading: true,
    userEmail: '',
}

const LOGIN_ROUTE = '/auth/login'
const DASHBOARD_ROUTE = '/dashboard'
const SUSPENDED_STATUS: SuspendedStatus = 'suspended'

const resolveSupportMessage = (email: string): string => {
    return `Akun Anda (${email}) telah di-suspend oleh administrator. Anda tidak dapat mengakses dashboard atau fitur lainnya saat ini.`
}

const SuspendedLoadingState = () => {
    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
            <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4" />
                <p className="text-slate-400">Memeriksa status akun...</p>
            </div>
        </div>
    )
}

export function SuspendedPage() {
    const [isLoading, setIsLoading] = useState(INITIAL_SUSPENDED_STATE.isLoading)
    const [userEmail, setUserEmail] = useState(INITIAL_SUSPENDED_STATE.userEmail)

    const router = useRouter()
    const supabase = createClientComponentClient()

    const checkUserStatus = useCallback(async () => {
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession()

            if (!session) {
                router.push(LOGIN_ROUTE)
                return
            }

            setUserEmail(session.user.email || '')

            const { data: profile, error } = await supabase
                .from('profiles')
                .select('subscription_status')
                .eq('user_id', session.user.id)
                .single()

            if (error) {
                toast.error('Terjadi kesalahan saat memeriksa status akun')
                setIsLoading(false)
                return
            }

            if (profile && profile.subscription_status !== SUSPENDED_STATUS) {
                router.push(DASHBOARD_ROUTE)
                return
            }

            setIsLoading(false)
        } catch {
            setIsLoading(false)
        }
    }, [router, supabase])

    useEffect(() => {
        checkUserStatus()
    }, [checkUserStatus])

    const handleLogout = async () => {
        try {
            await supabase.auth.signOut()
            router.push(LOGIN_ROUTE)
            toast.success('Berhasil logout')
        } catch {
            toast.error('Gagal logout')
        }
    }

    const handleRefreshStatus = () => {
        setIsLoading(true)
        checkUserStatus()
    }

    if (isLoading) {
        return <SuspendedLoadingState />
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
            <div className="max-w-md w-full">
                <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8 text-center">
                    <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                        <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"
                            />
                        </svg>
                    </div>

                    <h1 className="text-2xl font-bold text-white mb-2">Akun Anda Di-suspend</h1>

                    <p className="text-slate-400 mb-6 leading-relaxed">
                        {resolveSupportMessage(userEmail ? userEmail : '-')}
                    </p>

                    <div className="bg-slate-800/50 border border-slate-700/50 rounded-lg p-4 mb-6">
                        <h3 className="text-white font-medium mb-2">Informasi Penting</h3>
                        <ul className="text-sm text-slate-400 text-left space-y-1">
                            <li>• Semua bot Anda telah dinonaktifkan</li>
                            <li>• Akses dashboard telah diblokir</li>
                            <li>• Hubungi administrator untuk informasi lebih lanjut</li>
                        </ul>
                    </div>

                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 mb-6">
                        <h3 className="text-blue-400 font-medium mb-2">Butuh Bantuan?</h3>
                        <p className="text-sm text-slate-400">
                            Jika Anda merasa ini adalah kesalahan atau ingin mengajukan banding, silakan hubungi tim support kami.
                        </p>
                    </div>

                    <div className="space-y-3">
                        <button
                            onClick={handleRefreshStatus}
                            className="w-full px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center space-x-2"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                                />
                            </svg>
                            <span>Periksa Status Terbaru</span>
                        </button>

                        <button
                            onClick={handleLogout}
                            className="w-full px-4 py-3 bg-slate-700 hover:bg-slate-600 text-white rounded-lg font-medium transition-colors flex items-center justify-center space-x-2"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                                />
                            </svg>
                            <span>Logout</span>
                        </button>
                    </div>
                </div>

                <div className="text-center mt-6">
                    <p className="text-xs text-slate-500">© 2024 RuncubesApps. Semua hak dilindungi.</p>
                </div>
            </div>
        </div>
    )
}
