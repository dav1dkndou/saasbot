'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bot, CreditCard, DollarSign, Package, TrendingUp, User, X } from 'lucide-react'
import { useUserDetail } from '@/features/super-admin'

interface UserDetailModalProps {
    isOpen: boolean
    onClose: () => void
    userId: string
    userEmail: string
}

interface ProductVariant {
    id: string
    name: string
    price: number
    stock_quantity: number
}

interface UserProduct {
    id: string
    name: string
    price: number
    stock_quantity: number
    variants: ProductVariant[]
}

interface UserBot {
    id: string
    name: string
    username: string
    status: string
    created_at: string
    last_activity_at?: string | null
    webhook_url?: string | null
}

const formatDate = (value?: string | null) => {
    if (!value) return '-'
    return new Date(value).toLocaleDateString('id-ID')
}

const formatCurrency = (value?: number) =>
    new Intl.NumberFormat('id-ID').format(value ?? 0)

export function UserDetailModal({ isOpen, onClose, userId, userEmail }: UserDetailModalProps) {
    const [mounted, setMounted] = useState(false)
    const { data: userDetail, isPending: loading, error, refetch } = useUserDetail(userId, isOpen)
    const bots = (userDetail?.bots ?? []) as UserBot[]
    const products = (userDetail?.products ?? []) as UserProduct[]

    useEffect(() => {
        setMounted(true)
        return () => setMounted(false)
    }, [])

    useEffect(() => {
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose()
            }
        }

        if (isOpen) {
            document.addEventListener('keydown', handleEscape)
            document.body.style.overflow = 'hidden'
        }

        return () => {
            document.removeEventListener('keydown', handleEscape)
            document.body.style.overflow = 'unset'
        }
    }, [isOpen, onClose])

    const errorMessage = error?.message || null

    const modalContent = (
        <div
            className="user-detail-modal-backdrop flex items-center justify-center p-4"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose()
                }
            }}
        >
            <div
                className="user-detail-modal-content bg-gradient-to-br from-slate-900 to-slate-800 border border-slate-700/50 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden shadow-2xl"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="flex items-center justify-between p-6 border-b border-slate-700/50">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white font-medium">
                            {userEmail.charAt(0).toUpperCase()}
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-white">User Details</h2>
                            <p className="text-slate-400 text-sm">{userEmail}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 hover:bg-slate-700/50 rounded-lg transition-colors text-slate-400 hover:text-white"
                        aria-label="Close modal"
                        title="Close modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto max-h-[calc(90vh-120px)]">
                    {loading && (
                        <div className="flex items-center justify-center py-12">
                            <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                            <span className="ml-3 text-white">Loading user details...</span>
                        </div>
                    )}

                    {errorMessage && (
                        <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-4 text-center">
                            <p className="text-red-400">{errorMessage}</p>
                            <button
                                type="button"
                                onClick={() => refetch()}
                                className="mt-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm transition-colors"
                            >
                                Retry
                            </button>
                        </div>
                    )}

                    {userDetail && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                                    <div className="flex items-center gap-2 mb-3">
                                        <User className="w-5 h-5 text-blue-400" />
                                        <h3 className="text-white font-semibold">Informasi Pengguna</h3>
                                    </div>
                                    <div className="space-y-2 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Nama Lengkap:</span>
                                            <span className="text-white">{userDetail.full_name || '-'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Email:</span>
                                            <span className="text-white">{userDetail.email}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Telepon:</span>
                                            <span className="text-white">{userDetail.phone || '-'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Perusahaan:</span>
                                            <span className="text-white">{userDetail.company_name || '-'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Auth User ID:</span>
                                            <span className="text-white font-mono text-xs">{userDetail.user_id}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Profile ID:</span>
                                            <span className="text-white font-mono text-xs">{userDetail.id.slice(0, 8)}...</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Bergabung:</span>
                                            <span className="text-white">{formatDate(userDetail.created_at)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Terakhir Update:</span>
                                            <span className="text-white">{formatDate(userDetail.updated_at)}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                                    <div className="flex items-center gap-2 mb-3">
                                        <CreditCard className="w-5 h-5 text-green-400" />
                                        <h3 className="text-white font-semibold">Informasi Langganan</h3>
                                    </div>
                                    <div className="space-y-2 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Paket:</span>
                                            <span
                                                className={`px-2 py-1 rounded text-xs font-medium ${userDetail.subscription.plan_slug === 'pro'
                                                        ? 'bg-purple-500/20 text-purple-400'
                                                        : userDetail.subscription.plan_slug === 'basic'
                                                            ? 'bg-blue-500/20 text-blue-400'
                                                            : 'bg-gray-500/20 text-gray-400'
                                                    }`}
                                            >
                                                {userDetail.subscription.plan_name || 'Free'}
                                            </span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Status:</span>
                                            <span
                                                className={`px-2 py-1 rounded text-xs font-medium ${userDetail.subscription.status === 'active'
                                                        ? 'bg-green-500/20 text-green-400'
                                                        : userDetail.subscription.status === 'cancelled'
                                                            ? 'bg-yellow-500/20 text-yellow-400'
                                                            : 'bg-red-500/20 text-red-400'
                                                    }`}
                                            >
                                                {userDetail.subscription.status || 'Inactive'}
                                            </span>
                                        </div>
                                        {userDetail.subscription.price && (
                                            <div className="flex justify-between">
                                                <span className="text-slate-400">Harga:</span>
                                                <span className="text-white">
                                                    Rp {formatCurrency(userDetail.subscription.price)}/
                                                    {userDetail.subscription.billing_cycle === 'monthly' ? 'bulan' : 'tahun'}
                                                </span>
                                            </div>
                                        )}
                                        {userDetail.subscription.is_trial && (
                                            <div className="flex justify-between">
                                                <span className="text-slate-400">Status Trial:</span>
                                                <span className="text-yellow-400">Sedang Trial</span>
                                            </div>
                                        )}
                                        {userDetail.subscription.trial_ends_at && (
                                            <div className="flex justify-between">
                                                <span className="text-slate-400">Trial Berakhir:</span>
                                                <span className="text-white">{formatDate(userDetail.subscription.trial_ends_at)}</span>
                                            </div>
                                        )}
                                        {userDetail.subscription.current_period_end && (
                                            <div className="flex justify-between">
                                                <span className="text-slate-400">Berakhir:</span>
                                                <span className="text-white">{formatDate(userDetail.subscription.current_period_end)}</span>
                                            </div>
                                        )}
                                        {userDetail.subscription.auto_renew !== undefined && (
                                            <div className="flex justify-between">
                                                <span className="text-slate-400">Auto Renew:</span>
                                                <span className={userDetail.subscription.auto_renew ? 'text-green-400' : 'text-red-400'}>
                                                    {userDetail.subscription.auto_renew ? 'Aktif' : 'Nonaktif'}
                                                </span>
                                            </div>
                                        )}
                                        {userDetail.subscription.payment_failure_count !== undefined &&
                                            userDetail.subscription.payment_failure_count > 0 && (
                                                <div className="flex justify-between">
                                                    <span className="text-slate-400">Gagal Bayar:</span>
                                                    <span className="text-red-400">{userDetail.subscription.payment_failure_count}x</span>
                                                </div>
                                            )}
                                    </div>
                                </div>
                            </div>

                            <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <DollarSign className="w-5 h-5 text-yellow-400" />
                                    <h3 className="text-white font-semibold">Informasi Keuangan</h3>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Saldo Saat Ini:</span>
                                            <span className="text-white font-medium">Rp {formatCurrency(userDetail.balance)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Total Pengeluaran:</span>
                                            <span className="text-white font-medium">Rp {formatCurrency(userDetail.total_spent)}</span>
                                        </div>
                                    </div>
                                    <div className="space-y-2 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Revenue Total:</span>
                                            <span className="text-green-400 font-medium">Rp {formatCurrency(userDetail.usage.total_revenue)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">Revenue Bulan Ini:</span>
                                            <span className="text-green-400 font-medium">Rp {formatCurrency(userDetail.usage.revenue_this_month)}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-4">
                                    <TrendingUp className="w-5 h-5 text-green-400" />
                                    <h3 className="text-white font-semibold">Statistik Penggunaan</h3>
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                    <div className="text-center p-3 bg-slate-700/30 rounded-lg">
                                        <div className="text-2xl font-bold text-white">{userDetail.usage.total_transactions}</div>
                                        <div className="text-xs text-slate-400">Total Transaksi</div>
                                    </div>
                                    <div className="text-center p-3 bg-slate-700/30 rounded-lg">
                                        <div className="text-2xl font-bold text-green-400">Rp {formatCurrency(userDetail.usage.total_revenue)}</div>
                                        <div className="text-xs text-slate-400">Total Revenue</div>
                                    </div>
                                    <div className="text-center p-3 bg-slate-700/30 rounded-lg">
                                        <div className="text-2xl font-bold text-blue-400">{userDetail.usage.transactions_this_month}</div>
                                        <div className="text-xs text-slate-400">Transaksi Bulan Ini</div>
                                    </div>
                                    <div className="text-center p-3 bg-slate-700/30 rounded-lg">
                                        <div className="text-2xl font-bold text-purple-400">Rp {formatCurrency(userDetail.usage.revenue_this_month)}</div>
                                        <div className="text-xs text-slate-400">Revenue Bulan Ini</div>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-4">
                                    <Bot className="w-5 h-5 text-blue-400" />
                                    <h3 className="text-white font-semibold">Bot Telegram ({bots.length})</h3>
                                </div>
                                {bots.length > 0 ? (
                                    <div className="space-y-3">
                                        {bots.map((bot) => (
                                            <div key={bot.id} className="p-3 bg-slate-900/50 rounded-lg">
                                                <div className="flex items-center justify-between mb-2">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                                                            {bot.name.charAt(0).toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <div className="text-white font-medium">{bot.name}</div>
                                                            <div className="text-xs text-slate-400">@{bot.username}</div>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <span
                                                            className={`px-2 py-1 rounded text-xs font-medium ${bot.status === 'active'
                                                                    ? 'bg-green-500/20 text-green-400'
                                                                    : 'bg-slate-500/20 text-slate-400'
                                                                }`}
                                                        >
                                                            {bot.status}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                                                    <div className="flex justify-between">
                                                        <span className="text-slate-400">Dibuat:</span>
                                                        <span className="text-white">{formatDate(bot.created_at)}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-slate-400">Aktivitas Terakhir:</span>
                                                        <span className="text-white">
                                                            {bot.last_activity_at ? formatDate(bot.last_activity_at) : 'Belum ada aktivitas'}
                                                        </span>
                                                    </div>
                                                    {bot.webhook_url && (
                                                        <div className="flex justify-between md:col-span-2">
                                                            <span className="text-slate-400">Webhook:</span>
                                                            <span className="text-green-400">Terkonfigurasi</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-center py-8 text-slate-400">
                                        <Bot className="w-12 h-12 mx-auto mb-2 opacity-50" />
                                        <p>Belum ada bot yang dibuat</p>
                                    </div>
                                )}
                            </div>

                            <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2">
                                        <Package className="w-5 h-5 text-orange-400" />
                                        <h3 className="text-white font-semibold">
                                            Produk ({products.length} dari {userDetail.products_total})
                                        </h3>
                                    </div>
                                    {userDetail.products_total > 10 && (
                                        <span className="text-xs text-slate-400 bg-slate-700/40 px-2 py-1 rounded">
                                            Menampilkan 10 terbaru
                                        </span>
                                    )}
                                </div>
                                {products.length > 0 ? (
                                    <div className="space-y-4">
                                        {products.map((product) => (
                                            <div key={product.id} className="p-3 bg-slate-900/50 rounded-lg">
                                                <div className="flex items-center justify-between mb-2">
                                                    <div className="text-white font-medium">{product.name}</div>
                                                    <div className="text-right">
                                                        <div className="text-white font-medium">Rp {formatCurrency(product.price)}</div>
                                                        <div className="text-xs text-slate-400">{product.stock_quantity} stok tersedia</div>
                                                    </div>
                                                </div>
                                                {product.variants.length > 0 && (
                                                    <div className="mt-3 space-y-2">
                                                        <div className="text-xs text-slate-400 font-medium">Varian Produk:</div>
                                                        {product.variants.map((variant) => (
                                                            <div key={variant.id} className="flex items-center justify-between text-sm bg-slate-800/50 rounded p-2">
                                                                <span className="text-slate-300">{variant.name}</span>
                                                                <div className="text-right">
                                                                    <div className="text-white">Rp {formatCurrency(variant.price)}</div>
                                                                    <div className="text-xs text-slate-400">{variant.stock_quantity} stok</div>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-center py-8 text-slate-400">
                                        <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
                                        <p>Belum ada produk yang dibuat</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )

    if (!isOpen || !mounted) return null

    return typeof window !== 'undefined'
        ? createPortal(modalContent, document.body)
        : null
}
