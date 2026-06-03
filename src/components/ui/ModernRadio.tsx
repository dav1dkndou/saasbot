'use client'

import type { ReactNode } from 'react'

const SIZE_CLASSES = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6'
} as const

const DOT_SIZE_CLASSES = {
  sm: 'w-2 h-2',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3'
} as const

const VARIANT_CLASSES = {
  default: {
    unchecked: 'border-slate-600/50 hover:border-blue-500/50',
    checked: 'bg-blue-500/20 border-blue-500',
    dot: 'bg-blue-500',
    focus: 'focus:ring-blue-500/50'
  },
  success: {
    unchecked: 'border-slate-600/50 hover:border-green-500/50',
    checked: 'bg-green-500/20 border-green-500',
    dot: 'bg-green-500',
    focus: 'focus:ring-green-500/50'
  },
  warning: {
    unchecked: 'border-slate-600/50 hover:border-orange-500/50',
    checked: 'bg-orange-500/20 border-orange-500',
    dot: 'bg-orange-500',
    focus: 'focus:ring-orange-500/50'
  },
  error: {
    unchecked: 'border-slate-600/50 hover:border-red-500/50',
    checked: 'bg-red-500/20 border-red-500',
    dot: 'bg-red-500',
    focus: 'focus:ring-red-500/50'
  }
} as const

interface ModernRadioOption {
  value: string
  label: string
  description?: string
  icon?: ReactNode
  disabled?: boolean
}

interface ModernRadioProps {
  name: string
  value: string
  onChange: (value: string) => void
  options: ModernRadioOption[]
  size?: 'sm' | 'md' | 'lg'
  variant?: 'default' | 'success' | 'warning' | 'error'
  layout?: 'vertical' | 'horizontal'
}

export function ModernRadio({
  name,
  value,
  onChange,
  options,
  size = 'md',
  variant = 'default',
  layout = 'vertical'
}: ModernRadioProps) {
  const currentVariant = VARIANT_CLASSES[variant]

  return (
    <div className={`space-y-3 ${layout === 'horizontal' ? 'flex flex-wrap gap-4 space-y-0' : ''}`}>
      {options.map((option) => {
        const isSelected = value === option.value
        const isDisabled = option.disabled

        return (
          <div 
            key={option.value} 
            className={`flex items-start gap-3 ${layout === 'horizontal' ? 'flex-1 min-w-0' : ''}`}
          >
            <div className="relative flex items-center">
              <input
                type="radio"
                id={`${name}-${option.value}`}
                name={name}
                value={option.value}
                checked={isSelected}
                onChange={(e) => onChange(e.target.value)}
                disabled={isDisabled}
                className="sr-only"
              />
              <label
                htmlFor={`${name}-${option.value}`}
                className={`
                  relative flex items-center justify-center
                  ${SIZE_CLASSES[size]}
                  border-2 rounded-full
                  transition-all duration-200 cursor-pointer
                  ${isDisabled 
                    ? 'opacity-50 cursor-not-allowed bg-slate-700/50 border-slate-600/30' 
                    : isSelected 
                      ? `${currentVariant.checked} shadow-lg` 
                      : `bg-slate-700/50 ${currentVariant.unchecked}`
                  }
                  ${!isDisabled ? `hover:scale-105 ${currentVariant.focus} focus-within:ring-2` : ''}
                `}
              >
                {isSelected && (
                  <div 
                    className={`
                      ${DOT_SIZE_CLASSES[size]} 
                      ${currentVariant.dot} 
                      rounded-full 
                      transition-all duration-200
                      ${isSelected ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}
                    `} 
                  />
                )}
              </label>
            </div>
            
            <div className="flex-1">
              <label 
                htmlFor={`${name}-${option.value}`}
                className={`block font-medium cursor-pointer transition-colors flex items-center gap-2 ${
                  isDisabled ? 'text-slate-500' : isSelected ? 'text-blue-400' : 'text-white hover:text-blue-400'
                }`}
              >
                {option.icon && (
                  <span className={`${isDisabled ? 'opacity-50' : ''}`}>
                    {option.icon}
                  </span>
                )}
                {option.label}
              </label>
              {option.description && (
                <p className={`text-sm mt-1 ${isDisabled ? 'text-slate-600' : 'text-slate-400'}`}>
                  {option.description}
                </p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
