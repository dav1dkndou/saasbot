'use client'

import { useState } from 'react'
import { MessageCircle, Send, Loader2, AlertCircle } from 'lucide-react'
import { ResponsiveModal } from '@/components/ResponsiveModal'

const TELEGRAM_MESSAGE_MAX_LENGTH = 4096
const WARNING_LENGTH_THRESHOLD = TELEGRAM_MESSAGE_MAX_LENGTH * 0.9

const QUICK_MESSAGES = [
  'Terima kasih sudah berbelanja! Ada yang bisa kami bantu lagi?',
  'Halo! Pesanan Anda sedang diproses. Mohon ditunggu ya.',
  'Hi! Kami memiliki promo menarik untuk Anda. Cek sekarang!',
  'Terima kasih atas feedback-nya. Kami akan terus meningkatkan layanan.',
] as const

const SHORT_TEMPLATE_LENGTH = 40

const trimMessage = (message: string) => message.trim()

const getTruncatedTemplate = (template: string) => (
  template.length > SHORT_TEMPLATE_LENGTH
    ? `${template.slice(0, SHORT_TEMPLATE_LENGTH)}...`
    : template
)

const getCustomerIdentifier = (username?: string, telegramId?: string) => (
  username ? `@${username}` : `ID: ${telegramId}`
)

interface Customer {
  id: string
  bot_id: string
  telegram_id: string
  first_name: string
  last_name?: string
  full_name: string
  username?: string
}

interface SendMessageModalProps {
  customer: Customer | null
  isOpen: boolean
  onClose: () => void
  onSend: (message: string) => Promise<void>
  sending?: boolean
}

export function SendMessageModal({
  customer,
  isOpen,
  onClose,
  onSend,
  sending = false,
}: SendMessageModalProps) {
  const [message, setMessage] = useState('')
  const trimmedMessage = trimMessage(message)

  const handleSend = async () => {
    if (!trimmedMessage) {
      return
    }

    await onSend(trimmedMessage)
    setMessage('')
  }

  const handleQuickMessage = (text: string) => {
    setMessage(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSend()
    }
  }

  if (!customer) {
    return null
  }

  return (
    <ResponsiveModal isOpen={isOpen} onClose={onClose} title="Kirim Pesan">
      <div className="space-y-4">
        <div className="bg-slate-700/30 rounded-xl p-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold">
            {customer.first_name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div>
            <p className="text-white font-medium text-sm">{customer.full_name}</p>
            <p className="text-white/50 text-xs">
              {getCustomerIdentifier(customer.username, customer.telegram_id)}
            </p>
          </div>
          <div className="ml-auto">
            <MessageCircle className="w-5 h-5 text-blue-400" />
          </div>
        </div>

        <div>
          <p className="text-white/50 text-xs mb-2">Template Pesan Cepat:</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_MESSAGES.map((quickMessage) => (
              <button
                key={quickMessage}
                onClick={() => handleQuickMessage(quickMessage)}
                className="px-3 py-1.5 bg-slate-700/50 hover:bg-slate-600/50 border border-slate-600/30 rounded-lg text-white/70 text-xs transition-colors truncate max-w-[200px]"
                title={quickMessage}
              >
                {getTruncatedTemplate(quickMessage)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, TELEGRAM_MESSAGE_MAX_LENGTH))}
            onKeyDown={handleKeyDown}
            placeholder="Tulis pesan Anda di sini..."
            rows={5}
            className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl p-4 text-white placeholder:text-white/30 text-sm focus:outline-none focus:border-blue-500/50 resize-none"
            disabled={sending}
          />
          <div className="flex items-center justify-between mt-1">
            <p className="text-white/30 text-xs">
              ⌘+Enter untuk kirim
            </p>
            <p className={`text-xs ${message.length > WARNING_LENGTH_THRESHOLD ? 'text-yellow-400' : 'text-white/30'}`}>
              {message.length}/{TELEGRAM_MESSAGE_MAX_LENGTH}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-white/40">
          <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
          <span>Pesan akan dikirim melalui Telegram bot. Pastikan bot masih aktif dan customer belum memblokir bot.</span>
        </div>

        <div className="flex gap-3 pt-2">
          <button
            onClick={onClose}
            disabled={sending}
            className="flex-1 px-4 py-2.5 bg-slate-600 hover:bg-slate-500 text-white rounded-xl transition-colors text-sm font-medium disabled:opacity-50"
          >
            Batal
          </button>
          <button
            onClick={handleSend}
            disabled={sending || !trimmedMessage}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors text-sm font-medium disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Mengirim...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Kirim Pesan
              </>
            )}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  )
}
