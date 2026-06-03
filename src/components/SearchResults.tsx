'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  ShoppingBag,
  Bot,
  User,
  Receipt,
  X,
  Search,
  ArrowRight
} from 'lucide-react'

interface SearchResult {
  id: string
  type: 'transaction' | 'bot' | 'customer' | 'product'
  title: string
  subtitle?: string
  url?: string
  data?: unknown
}

interface SearchResultsProps {
  query: string
  results: SearchResult[]
  loading: boolean
  isOpen: boolean
  onClose: () => void
  onClear: () => void
}

const ICON_MAP: Record<SearchResult['type'], React.ReactNode> = {
  transaction: <Receipt className="w-4 h-4 text-green-400" />,
  bot: <Bot className="w-4 h-4 text-blue-400" />,
  customer: <User className="w-4 h-4 text-purple-400" />,
  product: <ShoppingBag className="w-4 h-4 text-orange-400" />
}

const TYPE_LABEL_MAP: Record<SearchResult['type'], string> = {
  transaction: 'Transaksi',
  bot: 'Bot',
  customer: 'Customer',
  product: 'Produk'
}

export function SearchResults({
  query,
  results,
  loading,
  isOpen,
  onClose,
  onClear
}: SearchResultsProps) {
  const router = useRouter()
  const resultsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return

    const handleEvent = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') {
        onClose()
        return
      }

      if (resultsRef.current && !resultsRef.current.contains(event.target as Node)) {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleEvent)
    document.addEventListener('keydown', handleEvent)

    return () => {
      document.removeEventListener('mousedown', handleEvent)
      document.removeEventListener('keydown', handleEvent)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleResultClick = (result: SearchResult) => {
    if (result.url) {
      router.push(result.url)
      onClose()
    }
  }

  return (
    <div
      ref={resultsRef}
      className="absolute top-full left-0 right-0 mt-2 bg-slate-800/95 backdrop-blur-md border border-slate-600/50 rounded-2xl shadow-2xl z-50 max-h-96 overflow-hidden"
    >
      <div className="flex items-center justify-between p-4 border-b border-slate-700/50">
        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-white/60" />
          <span className="text-sm font-medium text-white/80">
            Hasil pencarian untuk &ldquo;{query}&rdquo;
          </span>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="p-1 hover:bg-slate-700/50 rounded-lg transition-colors"
          title="Tutup pencarian"
        >
          <X className="w-4 h-4 text-white/60" />
        </button>
      </div>

      {loading && (
        <div className="p-6 text-center">
          <div className="w-6 h-6 border-2 border-white/20 border-t-white/60 rounded-full animate-spin mx-auto mb-2" />
          <p className="text-white/60 text-sm">Mencari...</p>
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="max-h-80 overflow-y-auto">
          {results.map((result, index) => (
            <button
              key={`${result.type}-${result.id}-${index}`}
              type="button"
              onClick={() => handleResultClick(result)}
              className="w-full flex items-center gap-3 p-4 hover:bg-slate-700/50 transition-colors text-left border-b border-slate-700/30 last:border-b-0"
            >
              <div className="flex-shrink-0 p-2 bg-slate-700/50 rounded-lg">
                {ICON_MAP[result.type]}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-medium text-white truncate">
                    {result.title}
                  </span>
                  <span className="text-xs text-white/50 bg-slate-600/50 px-2 py-0.5 rounded-full flex-shrink-0">
                    {TYPE_LABEL_MAP[result.type]}
                  </span>
                </div>
                {result.subtitle && (
                  <p className="text-sm text-white/60 truncate">
                    {result.subtitle}
                  </p>
                )}
              </div>

              <ArrowRight className="w-4 h-4 text-white/40 flex-shrink-0" />
            </button>
          ))}
        </div>
      )}

      {!loading && results.length === 0 && query.length >= 2 && (
        <div className="p-6 text-center">
          <Search className="w-12 h-12 text-white/20 mx-auto mb-3" />
          <p className="text-white/60 text-sm mb-2">Tidak ada hasil ditemukan</p>
          <p className="text-white/40 text-xs">
            Coba gunakan kata kunci yang berbeda
          </p>
        </div>
      )}

      {!loading && query.length < 2 && (
        <div className="p-6 text-center">
          <Search className="w-12 h-12 text-white/20 mx-auto mb-3" />
          <p className="text-white/60 text-sm mb-2">Mulai mengetik untuk mencari</p>
          <p className="text-white/40 text-xs">
            Cari transaksi, bot, customer, atau produk
          </p>
        </div>
      )}
    </div>
  )
}
