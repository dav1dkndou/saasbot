'use client'

import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}

const SIZE_CLASS_MAP = {
  sm: 'max-w-sm sm:max-w-md',
  md: 'max-w-md sm:max-w-lg',
  lg: 'max-w-lg sm:max-w-xl lg:max-w-2xl',
  xl: 'max-w-xl sm:max-w-2xl lg:max-w-4xl'
} as const

export function Modal({ isOpen, onClose, title, children, size = 'md' }: ModalProps) {
  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleEscKey)
      document.body.style.overflow = 'hidden'
    }

    return () => {
      document.removeEventListener('keydown', handleEscKey)
      document.body.style.overflow = 'unset'
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  const sizeClassName = SIZE_CLASS_MAP[size] ?? SIZE_CLASS_MAP.md

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="flex min-h-full items-center justify-center p-2 sm:p-4">
        <div className={`relative w-full ${sizeClassName} bg-slate-800/95 backdrop-blur-md border border-slate-600/50 rounded-xl sm:rounded-2xl shadow-2xl transform transition-all max-h-[95vh] overflow-hidden flex flex-col`}>
          <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-600/50 flex-shrink-0">
            <h2 className="text-lg sm:text-xl font-bold text-white truncate pr-4">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 text-white/60 hover:text-white hover:bg-slate-700/50 rounded-lg sm:rounded-xl transition-all duration-200 flex-shrink-0"
              aria-label="Tutup modal"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          <div className="p-4 sm:p-6 overflow-y-auto flex-1">
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
