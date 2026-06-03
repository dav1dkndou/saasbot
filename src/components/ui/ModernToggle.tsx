'use client'

import type { ReactNode } from 'react'

const SIZE_CLASSES = {
  sm: {
    track: 'w-8 h-4',
    thumb: 'w-3 h-3',
    translate: 'translate-x-4'
  },
  md: {
    track: 'w-10 h-5',
    thumb: 'w-4 h-4',
    translate: 'translate-x-5'
  },
  lg: {
    track: 'w-12 h-6',
    thumb: 'w-5 h-5',
    translate: 'translate-x-6'
  }
} as const

const VARIANT_CLASSES = {
  default: {
    trackOff: 'bg-slate-600/50 border-slate-500/50',
    trackOn: 'bg-blue-500 border-blue-500',
    thumb: 'bg-white',
    focus: 'focus:ring-blue-500/50'
  },
  success: {
    trackOff: 'bg-slate-600/50 border-slate-500/50',
    trackOn: 'bg-green-500 border-green-500',
    thumb: 'bg-white',
    focus: 'focus:ring-green-500/50'
  },
  warning: {
    trackOff: 'bg-slate-600/50 border-slate-500/50',
    trackOn: 'bg-orange-500 border-orange-500',
    thumb: 'bg-white',
    focus: 'focus:ring-orange-500/50'
  },
  error: {
    trackOff: 'bg-slate-600/50 border-slate-500/50',
    trackOn: 'bg-red-500 border-red-500',
    thumb: 'bg-white',
    focus: 'focus:ring-red-500/50'
  }
} as const

interface ModernToggleProps {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  description?: string
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  variant?: 'default' | 'success' | 'warning' | 'error'
  icon?: ReactNode
}

export function ModernToggle({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
  variant = 'default',
  icon
}: ModernToggleProps) {
  const currentSize = SIZE_CLASSES[size]
  const currentVariant = VARIANT_CLASSES[variant]

  return (
    <div className="flex items-start gap-3">
      <div className="relative flex items-center">
        <input
          type="checkbox"
          id={id}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          disabled={disabled}
          className="sr-only"
        />
        <label
          htmlFor={id}
          className={`
            relative inline-flex items-center cursor-pointer
            ${currentSize.track}
            border-2 rounded-full
            transition-all duration-300 ease-in-out
            ${disabled 
              ? 'opacity-50 cursor-not-allowed bg-slate-700/50 border-slate-600/30' 
              : checked 
                ? `${currentVariant.trackOn} shadow-lg` 
                : currentVariant.trackOff
            }
            ${!disabled ? `hover:scale-105 ${currentVariant.focus} focus-within:ring-2` : ''}
          `}
        >
          <span
            className={`
              ${currentSize.thumb}
              ${currentVariant.thumb}
              rounded-full shadow-lg
              transition-all duration-300 ease-in-out
              transform ${checked ? currentSize.translate : 'translate-x-0.5'}
              ${checked ? 'scale-110' : 'scale-100'}
            `}
          />
        </label>
      </div>
      
      {(label || description) && (
        <div className="flex-1">
          {label && (
            <label 
              htmlFor={id}
              className={`block font-medium cursor-pointer transition-colors flex items-center gap-2 ${
                disabled ? 'text-slate-500' : checked ? 'text-blue-400' : 'text-white hover:text-blue-400'
              }`}
            >
              {icon && (
                <span className={`${disabled ? 'opacity-50' : ''}`}>
                  {icon}
                </span>
              )}
              {label}
            </label>
          )}
          {description && (
            <p className={`text-sm mt-1 ${disabled ? 'text-slate-600' : 'text-slate-400'}`}>
              {description}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
