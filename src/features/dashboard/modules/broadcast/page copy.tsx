'use client'

import { logger } from '@/lib/logger';
import { useState, useEffect, useCallback, useRef } from 'react'
import {
    Send,
    Users,
    Image as ImageIcon,
    X,
    CheckCircle,
    AlertCircle,
    Loader2,
    Radio,
    Upload,
    Lightbulb
} from 'lucide-react'
import { toast } from 'sonner'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import Image from 'next/image'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { useSendBroadcast, useUploadBroadcastImage } from '@/features/broadcast'

interface Bot {
    id: string
    name: string
    telegram_token: string
}

const BROADCAST_COOLDOWN_MS = 5000
const BROADCAST_STATUS_POLL_INTERVAL_MS = 2000
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
const MESSAGE_LIMIT = {
    textOnly: 4096,
    withImageCaption: 1024,
}

const BROADCAST_INFO_ITEMS = [
    'Broadcast akan dikirim ke semua customers yang sudah /start bot',
    'Delay 100ms antar pesan untuk menghindari rate limit',
    'Customer yang memblokir bot tidak akan menerima pesan',
    'Gunakan HTML formatting untuk styling text',
    'Gambar dengan text akan dikirim sebagai caption (default)',
]

export default function BroadcastPage() {
    const { user } = useAuth();
    const [message, setMessage] = useState('')
    const [imageUrl, setImageUrl] = useState('')
    const [imageFile, setImageFile] = useState<File | null>(null)
    const [imagePreview, setImagePreview] = useState('')
    const [sendSeparately, setSendSeparately] = useState(false)
    const [broadcasting, setBroadcasting] = useState(false)
    const [uploadingImage, setUploadingImage] = useState(false)
    const [availableBots, setAvailableBots] = useState<Bot[]>([])
    const [selectedBotId, setSelectedBotId] = useState('')
    const [customersCount, setCustomersCount] = useState(0)
    const [loadingCustomers, setLoadingCustomers] = useState(false)
    const [loadingBots, setLoadingBots] = useState(true)
    const [broadcastResult, setBroadcastResult] = useState<{
        sent: number
        failed: number
        total: number
        failed_customers?: Array<{ id: number; name: string; error: string }>
    } | null>(null)
    const [pollingBroadcastId, setPollingBroadcastId] = useState<string | null>(null)
    const supabase = createClientComponentClient()

    // Anti-double-click protection
    const lastBroadcastTimeRef = useRef<number>(0)

    // Poll broadcast status when processing in background
    useEffect(() => {
        if (!pollingBroadcastId) return

        let cancelled = false
        const poll = async () => {
            try {
                const res = await fetch(`/api/broadcast/status?id=${pollingBroadcastId}`)
                if (!res.ok || cancelled) return
                const data = await res.json()
                const job = data.data || data

                if (job.status === 'not_found') {
                    // Job expired or not found, stop polling
                    setPollingBroadcastId(null)
                    setBroadcasting(false)
                    return
                }

                // Update progress in real-time
                if (job.progress) {
                    setBroadcastResult(prev => ({
                        sent: job.progress.sent || 0,
                        failed: job.progress.failed || 0,
                        total: job.progress.total || prev?.total || 0,
                        failed_customers: prev?.failed_customers,
                    }))
                }

                // Stop polling when completed or failed
                if (job.status === 'completed' || job.status === 'failed') {
                    setPollingBroadcastId(null)
                    setBroadcasting(false)
                    if (job.status === 'completed') {
                        toast.success('Broadcast selesai', {
                            description: `Terkirim: ${job.progress.sent} dari ${job.progress.total} customers`
                        })
                    }
                }
            } catch (err) {
                console.error('Broadcast polling error:', err)
            }
        }

        // Poll immediately, then every 2s
        const timer = setInterval(poll, BROADCAST_STATUS_POLL_INTERVAL_MS)
        poll()

        return () => {
            cancelled = true
            clearInterval(timer)
        }
    }, [pollingBroadcastId])

    // React Query hooks
    const sendBroadcastMutation = useSendBroadcast()
    const uploadImageMutation = useUploadBroadcastImage()
    const fetchCustomersCount = useCallback(async (botId: string) => {
        try {
            setLoadingCustomers(true)

            // Count active customers for this bot
            const { count } = await supabase
                .from('customers')
                .select('*', { count: 'exact', head: true })
                .eq('bot_id', botId)
                .eq('status', 'active')
                .not('telegram_id', 'is', null)

            setCustomersCount(count || 0)
        } catch (error) {
            console.error('Error fetching customers count:', error)
        } finally {
            setLoadingCustomers(false)
        }
    }, [supabase])

    const fetchBots = useCallback(async () => {
        try {
            setLoadingBots(true)
            if (!user) return

            // Get user's stores with bots
            const { data: stores } = await supabase
                .from('stores')
                .select(`
                    id,
                    bot_id,
                    bots (
                        id,
                        name,
                        telegram_token
                    )
                `)
                .eq('user_id', user.id)

            if (!stores || stores.length === 0) {
                setAvailableBots([])
                return
            }

            // Extract unique bots
            const botsMap = new Map<string, Bot>()
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            stores.forEach((store: any) => {
                const bot = store.bots
                if (bot && !botsMap.has(bot.id)) {
                    botsMap.set(bot.id, {
                        id: bot.id,
                        name: bot.name,
                        telegram_token: bot.telegram_token
                    })
                }
            })

            const bots = Array.from(botsMap.values())
            setAvailableBots(bots)

            // Auto-select first bot
            if (bots.length > 0 && !selectedBotId) {
                setSelectedBotId(bots[0].id)
            }
        } catch (error) {
            console.error('Error fetching bots:', error)
            toast.error('Gagal memuat daftar bot')
        } finally {
            setLoadingBots(false)
        }
    }, [supabase, selectedBotId, user])

    // Fetch bots on mount
    useEffect(() => {
        fetchBots()
    }, [fetchBots])

    // Fetch customers count when bot changes
    useEffect(() => {
        if (selectedBotId) {
            fetchCustomersCount(selectedBotId)
        }
    }, [selectedBotId, fetchCustomersCount])





    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        // Validate file type
        if (!file.type.startsWith('image/')) {
            toast.error('File harus berupa gambar')
            return
        }

        // Validate file size (max 5MB)
        if (file.size > MAX_IMAGE_SIZE_BYTES) {
            toast.error(`Ukuran file maksimal ${Math.floor(MAX_IMAGE_SIZE_BYTES / 1024 / 1024)}MB`)
            return
        }

        setImageFile(file)

        // Create preview
        const reader = new FileReader()
        reader.onloadend = () => {
            setImagePreview(reader.result as string)
        }
        reader.readAsDataURL(file)
    }

    const uploadImage = async () => {
        if (!imageFile) return null

        try {
            setUploadingImage(true)

            const { data: { session } } = await supabase.auth.getSession()
            if (!session) {
                toast.error('Sesi Anda telah berakhir')
                return null
            }

            const uploadedUrl = await uploadImageMutation.mutateAsync({
                file: imageFile,
                accessToken: session.access_token
            })

            return uploadedUrl
        } catch (error) {
            console.error('Upload error:', error)
            const errorMessage = error instanceof Error ? error.message : 'Gagal upload gambar'
            toast.error('Gagal upload gambar', {
                description: errorMessage
            })
            return null
        } finally {
            setUploadingImage(false)
        }
    }

    const removeImage = () => {
        setImageFile(null)
        setImagePreview('')
        setImageUrl('')
    }

    const handleBroadcast = async () => {
        // Anti-double-click: Check if already broadcasting or within cooldown
        if (broadcasting || pollingBroadcastId) {
            logger.dev('[Broadcast] Already broadcasting, ignoring duplicate click')
            return
        }

        const now = Date.now()
        const timeSinceLastBroadcast = now - lastBroadcastTimeRef.current
        if (timeSinceLastBroadcast < BROADCAST_COOLDOWN_MS) {
            const remainingSeconds = Math.ceil((BROADCAST_COOLDOWN_MS - timeSinceLastBroadcast) / 1000)
            toast.error(`Mohon tunggu ${remainingSeconds} detik sebelum broadcast lagi`)
            logger.dev('[Broadcast] Cooldown active, blocking duplicate broadcast')
            return
        }

        if (!message.trim()) {
            toast.error('Pesan tidak boleh kosong')
            return
        }

        if (!selectedBotId) {
            toast.error('Pilih bot terlebih dahulu')
            return
        }

        if (customersCount === 0) {
            toast.error('Tidak ada customer yang bisa menerima broadcast')
            return
        }

        // Set last broadcast time immediately to prevent double-click
        lastBroadcastTimeRef.current = now

        let keepBroadcasting = false

        try {
            setBroadcasting(true)
            setBroadcastResult(null)

            // Get session token
            const { data: { session } } = await supabase.auth.getSession()

            if (!session) {
                toast.error('Sesi Anda telah berakhir. Silakan login kembali.')
                return
            }

            // Upload image first if file is selected
            let finalImageUrl = imageUrl.trim()
            if (imageFile) {
                const uploadedUrl = await uploadImage()
                if (!uploadedUrl) {
                    return
                }
                finalImageUrl = uploadedUrl
            }

            const result = await sendBroadcastMutation.mutateAsync({
                params: {
                    message: message.trim(),
                    image_url: finalImageUrl || undefined,
                    send_separately: sendSeparately,
                    bot_id: selectedBotId
                },
                accessToken: session.access_token
            })

            if (result.success) {
                if (result.status === 'processing') {
                    // Fire-and-forget: start polling for real-time progress
                    setBroadcastResult({
                        sent: 0,
                        failed: 0,
                        total: result.total_customers,
                    })

                    if (result.broadcast_id) {
                        setPollingBroadcastId(result.broadcast_id)
                        keepBroadcasting = true
                    } else {
                        toast.error('Broadcast diproses tanpa ID tracking, silakan cek ulang beberapa saat lagi')
                    }

                    toast.success('Broadcast dimulai', {
                        description: `Mengirim ke ${result.total_customers} customers...`
                    })
                } else {
                    setBroadcastResult({
                        sent: result.sent_count,
                        failed: result.failed_count,
                        total: result.total_customers,
                        failed_customers: result.failed_customers
                    })

                    const successMsg = result.failed_count > 0
                        ? `Terkirim ke ${result.sent_count} dari ${result.total_customers} customers. ${result.failed_count} gagal.`
                        : `Broadcast berhasil terkirim ke ${result.sent_count} customers!`

                    toast.success('Broadcast selesai', {
                        description: successMsg
                    })
                }

                // Reset form
                setMessage('')
                setImageUrl('')
                setImageFile(null)
                setImagePreview('')
            } else {
                throw new Error('Broadcast gagal diproses')
            }

        } catch (error) {
            console.error('Broadcast error:', error)
            const errorMessage = error instanceof Error ? error.message : 'Gagal mengirim broadcast'
            toast.error('Gagal mengirim broadcast', {
                description: errorMessage
            })
        } finally {
            if (!keepBroadcasting) {
                setBroadcasting(false)
            }
        }
    }

    const hasImage = Boolean(imagePreview || imageUrl)
    const currentMessageLimit = hasImage && !sendSeparately
        ? MESSAGE_LIMIT.withImageCaption
        : MESSAGE_LIMIT.textOnly
    const isBusy = broadcasting || uploadingImage || Boolean(pollingBroadcastId)

    return (
        <div className="min-h-screen p-3 sm:p-4 lg:p-6">
            <div className="max-w-5xl mx-auto space-y-4 sm:space-y-6">
                {/* Header */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                        <h1 className="text-xl xs:text-2xl sm:text-3xl lg:text-4xl font-bold bg-gradient-to-r from-white to-gray-300 bg-clip-text text-transparent leading-tight">
                            Broadcast Message
                        </h1>
                        <p className="text-gray-400 mt-1 sm:mt-2 text-xs sm:text-sm lg:text-base">
                            Kirim pesan ke semua customers yang sudah /start bot Anda
                        </p>
                    </div>

                    {/* Customers Count */}
                    <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/50 rounded-xl p-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-blue-600 rounded-full flex items-center justify-center">
                                <Users className="w-5 h-5 text-white" />
                            </div>
                            <div>
                                <div className="text-white/60 text-xs">Total Recipients</div>
                                <div className="text-white font-bold text-lg">
                                    {loadingCustomers ? (
                                        <Loader2 className="w-4 h-4 animate-spin inline" />
                                    ) : (
                                        customersCount.toLocaleString()
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                    {/* Left: Form */}
                    <div className="lg:col-span-2 space-y-4">
                        {/* Bot Selection */}
                        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6">
                            <label className="block text-white font-medium mb-3">
                                Pilih Bot
                            </label>
                            {loadingBots ? (
                                <div className="flex items-center gap-2 text-slate-400">
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Memuat daftar bot...</span>
                                </div>
                            ) : availableBots.length === 0 ? (
                                <div className="text-slate-400 text-sm">
                                    Tidak ada bot tersedia. Silakan buat bot terlebih dahulu.
                                </div>
                            ) : (
                                <>
                                    <select
                                        value={selectedBotId}
                                        onChange={(e) => setSelectedBotId(e.target.value)}
                                        className="w-full bg-slate-700/50 border border-slate-600 rounded-xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        {availableBots.map((bot) => (
                                            <option key={bot.id} value={bot.id}>
                                                {bot.name}
                                            </option>
                                        ))}
                                    </select>
                                    <p className="text-slate-400 text-xs mt-2">
                                        Broadcast akan dikirim ke semua customers yang terhubung dengan bot ini
                                    </p>
                                </>
                            )}
                        </div>

                        {/* Message Input */}
                        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6">
                            <label className="block text-white font-medium mb-3">
                                Pesan Broadcast
                            </label>
                            <textarea
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="Tulis pesan yang ingin Anda broadcast ke semua customers..."
                                className="w-full bg-slate-700/50 border border-slate-600 rounded-xl p-4 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[200px] resize-none"
                                maxLength={currentMessageLimit}
                            />
                            <div className="flex justify-between items-center mt-2">
                                <p className="flex items-start gap-2 text-slate-400 text-xs">
                                    <Lightbulb className="w-4 h-4 mt-0.5 text-yellow-400" />
                                    <span>Tip: Gunakan HTML formatting untuk bold, italic, dll.</span>
                                </p>
                                <p className="text-slate-400 text-xs">
                                    {message.length}/{currentMessageLimit} karakter
                                </p>
                            </div>
                            {hasImage && !sendSeparately && (
                                <p className="text-slate-500 text-xs mt-1">
                                    Dengan gambar sebagai caption, Telegram membatasi pesan maksimal {MESSAGE_LIMIT.withImageCaption} karakter.
                                </p>
                            )}
                        </div>

                        {/* Image Upload (Optional) */}
                        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6">
                            <label className=" text-white font-medium mb-3 flex items-center gap-2">
                                <ImageIcon className="w-4 h-4" />
                                Gambar (Opsional)
                            </label>

                            {/* Show preview if image exists */}
                            {(imagePreview || imageUrl) && (
                                <div className="mb-4 relative">
                                    <Image
                                        width={400}
                                        height={300}
                                        src={imagePreview || imageUrl}
                                        alt="Preview"
                                        className="rounded-lg max-w-full h-auto max-h-64 border border-slate-600"
                                    />
                                    <button
                                        onClick={removeImage}
                                        className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-2 rounded-full transition-colors"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            )}

                            {/* Send Mode Toggle - only show if image exists */}
                            {(imagePreview || imageUrl) && (
                                <div className="mb-4 bg-slate-700/30 rounded-xl p-4">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-white font-medium text-sm">Kirim Terpisah</div>
                                            <div className="text-slate-400 text-xs mt-1">
                                                {sendSeparately ? 'Text dan gambar akan dikirim terpisah' : 'Text akan jadi caption gambar'}
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => setSendSeparately(!sendSeparately)}
                                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${sendSeparately ? 'bg-blue-600' : 'bg-slate-600'
                                                }`}
                                        >
                                            <span
                                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${sendSeparately ? 'translate-x-6' : 'translate-x-1'
                                                    }`}
                                            />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Upload or URL input */}
                            {!imagePreview && !imageUrl && (
                                <div className="space-y-3">
                                    {/* File Upload Button */}
                                    <label className="block">
                                        <div className="border-2 border-dashed border-slate-600 hover:border-blue-500 rounded-xl p-6 text-center cursor-pointer transition-colors">
                                            <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                                            <p className="text-slate-300 text-sm font-medium mb-1">
                                                Upload Gambar
                                            </p>
                                            <p className="text-slate-400 text-xs">
                                                Klik untuk memilih atau drag & drop
                                            </p>
                                            <p className="text-slate-500 text-xs mt-1">
                                                Max 5MB (JPG, PNG, GIF)
                                            </p>
                                        </div>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleFileSelect}
                                            className="hidden"
                                        />
                                    </label>

                                    <div className="flex items-center gap-2">
                                        <div className="flex-1 border-t border-slate-600"></div>
                                        <span className="text-slate-400 text-xs">ATAU</span>
                                        <div className="flex-1 border-t border-slate-600"></div>
                                    </div>

                                    {/* URL Input */}
                                    <input
                                        type="url"
                                        value={imageUrl}
                                        onChange={(e) => setImageUrl(e.target.value)}
                                        placeholder="https://example.com/image.jpg"
                                        className="w-full bg-slate-700/50 border border-slate-600 rounded-xl p-4 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                    <p className="text-slate-400 text-xs">
                                        Atau masukkan URL gambar
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Broadcast Button */}
                        <button
                            onClick={handleBroadcast}
                            disabled={!message.trim() || !selectedBotId || isBusy || customersCount === 0}
                            className="w-full bg-gradient-to-r from-green-600 to-green-700 hover:from-green-500 hover:to-green-600 disabled:from-gray-600 disabled:to-gray-700 disabled:cursor-not-allowed text-white px-6 py-4 rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-3 text-base shadow-lg"
                        >
                            {uploadingImage ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    Uploading Image...
                                </>
                            ) : broadcasting ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    Mengirim Broadcast...
                                </>
                            ) : (
                                <>
                                    <Radio className="w-5 h-5" />
                                    Kirim Broadcast ke {customersCount} Customers
                                </>
                            )}
                        </button>
                    </div>

                    {/* Right: Preview & Results */}
                    <div className="space-y-4">
                        {/* Preview */}
                        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6">
                            <h3 className="text-white font-medium mb-4 flex items-center gap-2">
                                <Send className="w-4 h-4" />
                                Preview Pesan
                            </h3>

                            {message.trim() ? (
                                <div className="bg-slate-700/50 rounded-lg p-4 border-l-4 border-blue-500">
                                    <p className="text-slate-300 text-sm whitespace-pre-wrap break-words">
                                        {message}
                                    </p>
                                    {(imagePreview || imageUrl) && (
                                        <div className="mt-3">
                                            <Image
                                                width={400}
                                                height={300}
                                                src={imagePreview || imageUrl}
                                                alt="Preview"
                                                className="rounded-lg max-w-full h-auto"
                                                onError={(e) => {
                                                    e.currentTarget.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3Crect fill="%23334155" width="100" height="100"/%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em" fill="%23cbd5e1" font-size="14"%3EInvalid URL%3C/text%3E%3C/svg%3E'
                                                }}
                                            />
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="text-slate-400 text-sm text-center py-8">
                                    Preview akan muncul di sini
                                </div>
                            )}
                        </div>

                        {/* Broadcast Result */}
                        {broadcastResult && (
                            <div className={`bg-gradient-to-br backdrop-blur-sm rounded-2xl p-6 ${pollingBroadcastId
                                ? 'from-blue-500/10 to-blue-600/10 border border-blue-500/30'
                                : 'from-green-500/10 to-green-600/10 border border-green-500/30'
                            }`}>
                                <h3 className="text-white font-medium mb-4 flex items-center gap-2">
                                    {pollingBroadcastId ? (
                                        <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
                                    ) : (
                                        <CheckCircle className="w-5 h-5 text-green-400" />
                                    )}
                                    {pollingBroadcastId ? 'Mengirim Broadcast...' : 'Hasil Broadcast'}
                                </h3>

                                {/* Progress bar */}
                                {broadcastResult.total > 0 && (
                                    <div className="mb-4">
                                        <div className="w-full bg-slate-700 rounded-full h-2.5 overflow-hidden">
                                            <div
                                                className={`h-2.5 rounded-full transition-all duration-500 ${pollingBroadcastId ? 'bg-blue-500' : 'bg-green-500'}`}
                                                style={{ width: `${Math.min(100, ((broadcastResult.sent + broadcastResult.failed) / broadcastResult.total) * 100)}%` }}
                                            />
                                        </div>
                                        <div className="text-xs text-slate-400 mt-1 text-right">
                                            {broadcastResult.sent + broadcastResult.failed} / {broadcastResult.total}
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-3">
                                    <div className="flex justify-between items-center">
                                        <span className="text-slate-300 text-sm">Total Customers:</span>
                                        <span className="text-white font-bold">{broadcastResult.total}</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-green-400 text-sm">Berhasil Terkirim:</span>
                                        <span className="text-green-400 font-bold">{broadcastResult.sent}</span>
                                    </div>
                                    {broadcastResult.failed > 0 && (
                                        <div className="flex justify-between items-center">
                                            <span className="text-red-400 text-sm">Gagal:</span>
                                            <span className="text-red-400 font-bold">{broadcastResult.failed}</span>
                                        </div>
                                    )}
                                    <div className="pt-3 border-t border-slate-600">
                                        <div className="text-xs text-slate-400">
                                            Success Rate: {broadcastResult.total > 0 ? ((broadcastResult.sent / broadcastResult.total) * 100).toFixed(1) : '0.0'}%
                                        </div>
                                    </div>

                                    {/* Failed Customers Details */}
                                    {broadcastResult.failed_customers && broadcastResult.failed_customers.length > 0 && (
                                        <div className="mt-4 pt-4 border-t border-slate-600">
                                            <div className="text-sm text-slate-300 font-medium mb-2">
                                                Detail Customers Gagal:
                                            </div>
                                            <div className="max-h-48 overflow-y-auto space-y-2">
                                                {broadcastResult.failed_customers.map((customer, idx) => (
                                                    <div key={idx} className="bg-slate-700/30 rounded-lg p-3 text-xs">
                                                        <div className="text-white font-medium">{customer.name}</div>
                                                        <div className="text-red-400 mt-1">
                                                            Error: {customer.error}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Info */}
                        <div className="bg-blue-500/10 backdrop-blur-sm border border-blue-500/30 rounded-2xl p-6">
                            <h3 className="text-blue-400 font-medium mb-3 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4" />
                                Informasi Penting
                            </h3>
                            <ul className="text-slate-300 text-xs space-y-2">
                                {BROADCAST_INFO_ITEMS.map((item) => (
                                    <li key={item} className="flex gap-2">
                                        <span className="text-blue-400">•</span>
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
