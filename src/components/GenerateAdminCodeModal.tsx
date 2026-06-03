'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Copy, Settings, Users, ShoppingBag, BarChart3, MessageSquare, Loader2, CheckCircle, Key } from 'lucide-react'
import { useGenerateAdminCode } from '@/features/admin'
import type { AdminActivationConfig } from '@/features/admin'

const COPY_SUCCESS_TIMEOUT_MS = 2000

const ADMIN_FEATURES = [
  {
    key: 'notifications' as const,
    icon: MessageSquare,
    title: 'Real-time Notifications',
    description: 'Notifikasi otomatis untuk pesanan baru, pembayaran, dll'
  },
  {
    key: 'broadcast' as const,
    icon: MessageSquare,
    title: 'Broadcast Management',
    description: 'Kirim pesan broadcast ke semua customer'
  },
  {
    key: 'stockManagement' as const,
    icon: ShoppingBag,
    title: 'Stock Management',
    description: 'Kelola stok produk, tambah/edit/hapus produk'
  },
  {
    key: 'orderManagement' as const,
    icon: Settings,
    title: 'Order Management',
    description: 'Lihat dan kelola pesanan (approve, reject, update status)'
  },
  {
    key: 'customerManagement' as const,
    icon: Users,
    title: 'Customer Management',
    description: 'Lihat data customer dan statistik'
  },
  {
    key: 'transactionManagement' as const,
    icon: BarChart3,
    title: 'Transaction Management',
    description: 'Monitor transaksi dan withdrawal requests'
  },
  {
    key: 'analytics' as const,
    icon: BarChart3,
    title: 'Analytics Dashboard',
    description: 'Statistik penjualan dan performa toko'
  }
] as const

interface BotWithStats {
  id: string
  user_id: string
  name: string
  username: string
  telegram_token: string
  description?: string | null
  status: 'active' | 'inactive' | 'suspended' | 'error'
  webhook_url?: string | null
  settings?: Record<string, unknown>
  usage_count?: number
  last_activity_at?: string | null
  created_at: string
  updated_at: string
  totalOrders?: number
  totalRevenue?: number
  activeUsers?: number
  responseRate?: number
}

interface GenerateAdminCodeModalProps {
  bot: BotWithStats
  onClose: () => void
}

export function GenerateAdminCodeModal({ bot, onClose }: GenerateAdminCodeModalProps) {
  const copySuccessTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [config, setConfig] = useState<AdminActivationConfig>({
    adminTelegramId: '',
    adminName: 'Admin',
    features: {
      notifications: true,
      broadcast: true,
      stockManagement: true,
      orderManagement: true,
      customerManagement: true,
      transactionManagement: true,
      analytics: true
    }
  })
  const [error, setError] = useState<string | null>(null)
  const [activationCode, setActivationCode] = useState<string | null>(null)
  const [copySuccess, setCopySuccess] = useState(false)

  const generateMutation = useGenerateAdminCode()

  const canGenerate = useMemo(
    () => Boolean(config.adminTelegramId.trim() && config.adminName.trim()),
    [config.adminTelegramId, config.adminName]
  )

  useEffect(() => {
    return () => {
      if (copySuccessTimeoutRef.current) {
        clearTimeout(copySuccessTimeoutRef.current)
      }
    }
  }, [])

  const handleFeatureToggle = (feature: keyof AdminActivationConfig['features']) => {
    setConfig((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        [feature]: !prev.features[feature]
      }
    }))
  }

  const handleGenerate = async () => {
    if (!config.adminTelegramId.trim()) {
      setError('Admin Telegram ID wajib diisi')
      return
    }

    if (!config.adminName.trim()) {
      setError('Nama admin wajib diisi')
      return
    }

    setError(null)

    try {
      const result = await generateMutation.mutateAsync({
        bot_id: bot.id,
        bot_token: bot.telegram_token,
        config
      })
      setActivationCode(result.activation_code)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan')
    }
  }

  const handleCopyCode = async () => {
    if (!activationCode) {
      return
    }

    try {
      await navigator.clipboard.writeText(activationCode)
      setCopySuccess(true)
      if (copySuccessTimeoutRef.current) {
        clearTimeout(copySuccessTimeoutRef.current)
      }
      copySuccessTimeoutRef.current = setTimeout(() => setCopySuccess(false), COPY_SUCCESS_TIMEOUT_MS)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-slate-800 rounded-2xl border border-slate-600/50 p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Key className="w-6 h-6 text-green-400" />
              Generate Admin Activation Code
            </h2>
            <p className="text-white/60 text-sm mt-1">
              Generate kode aktivasi admin untuk {bot.name} (@{bot.username})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            title="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 mb-6">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        <div className="space-y-6">
          {activationCode && (
            <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-6">
              <div className="flex items-center gap-2 mb-4">
                <CheckCircle className="w-6 h-6 text-green-400" />
                <h3 className="text-green-400 font-semibold">Kode Aktivasi Admin Berhasil Dibuat!</h3>
              </div>

              <div className="bg-slate-900/50 rounded-lg p-4 mb-4">
                <div className="flex items-center justify-between">
                  <code className="text-green-400 font-mono text-lg tracking-wider">
                    {activationCode}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/30 text-green-400 rounded-lg transition-colors"
                  >
                    {copySuccess ? (
                      <>
                        <CheckCircle className="w-4 h-4" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-3 text-sm text-white/80">
                <h4 className="font-semibold text-white">Cara Menggunakan:</h4>
                <ol className="list-decimal list-inside space-y-2 ml-4">
                  <li>Copy kode aktivasi di atas</li>
                  <li>Buka bot Telegram: <span className="font-mono bg-slate-700 px-2 py-1 rounded">@{bot.username}</span></li>
                  <li>Ketik: <span className="font-mono bg-slate-700 px-2 py-1 rounded">/admincode {activationCode}</span></li>
                  <li>Bot akan mengaktifkan fitur admin untuk Telegram ID: <span className="font-mono bg-slate-700 px-2 py-1 rounded">{config.adminTelegramId}</span></li>
                  <li>Menu admin akan muncul di bot customer</li>
                </ol>

                <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                  <p className="text-blue-400 text-xs">
                    <strong>Tips:</strong> Kode aktivasi ini hanya berlaku untuk bot ini dan Telegram ID yang sudah ditentukan.
                    Fitur admin akan langsung terintegrasi dalam bot customer yang sudah berjalan.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 px-4 py-3 bg-green-500 hover:bg-green-600 text-white rounded-lg transition-colors font-semibold"
                >
                  Selesai
                </button>
              </div>
            </div>
          )}

          {!activationCode && (
            <>
              <div>
                <h3 className="text-white font-semibold mb-4">Konfigurasi Admin</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-white/80 text-sm font-medium mb-2">
                      Admin Telegram ID *
                    </label>
                    <input
                      type="text"
                      value={config.adminTelegramId}
                      onChange={(e) => setConfig((prev) => ({ ...prev, adminTelegramId: e.target.value }))}
                      placeholder="Masukkan Telegram ID admin (contoh: 123456789)"
                      className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                    />
                    <p className="text-white/50 text-xs mt-1">
                      Dapatkan ID dengan mengirim /start ke @userinfobot
                    </p>
                  </div>

                  <div>
                    <label className="block text-white/80 text-sm font-medium mb-2">
                      Nama Admin *
                    </label>
                    <input
                      type="text"
                      value={config.adminName}
                      onChange={(e) => setConfig((prev) => ({ ...prev, adminName: e.target.value }))}
                      placeholder="Nama untuk admin (contoh: John Admin)"
                      className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                    />
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-white font-semibold mb-4">Fitur Admin Bot</h3>
                <div className="grid grid-cols-1 gap-3">
                  {ADMIN_FEATURES.map((feature) => {
                    const Icon = feature.icon
                    return (
                      <div
                        key={feature.key}
                        className={`p-4 rounded-lg border transition-all duration-200 cursor-pointer ${
                          config.features[feature.key]
                            ? 'bg-green-500/10 border-green-500/30'
                            : 'bg-slate-700/30 border-slate-600/30 hover:bg-slate-700/50'
                        }`}
                        onClick={() => handleFeatureToggle(feature.key)}
                      >
                        <div className="flex items-start gap-3">
                          <div className={`p-2 rounded-lg ${
                            config.features[feature.key] ? 'bg-green-500/20' : 'bg-slate-600/30'
                          }`}>
                            <Icon className={`w-4 h-4 ${
                              config.features[feature.key] ? 'text-green-400' : 'text-white/60'
                            }`} />
                          </div>
                          <div className="flex-1">
                            <h4 className="text-white font-medium">{feature.title}</h4>
                            <p className="text-white/60 text-sm">{feature.description}</p>
                          </div>
                          <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                            config.features[feature.key]
                              ? 'bg-green-500 border-green-500'
                              : 'border-slate-500'
                          }`}>
                            {config.features[feature.key] && (
                              <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                              </svg>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={generateMutation.isPending}
                  className="flex-1 px-4 py-3 bg-slate-700/50 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={generateMutation.isPending || !canGenerate}
                  className="flex-1 px-4 py-3 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 disabled:opacity-50 text-white rounded-lg transition-all duration-300 flex items-center justify-center gap-2"
                >
                  {generateMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <Key className="w-4 h-4" />
                      Generate Activation Code
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
