'use client'

import { Check } from 'lucide-react'

const SIZE_CLASSES = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6'
} as const

const ICON_SIZE_CLASSES = {
  sm: 'w-3 h-3',
  md: 'w-3.5 h-3.5',
  lg: 'w-4 h-4'
} as const

const VARIANT_CLASSES = {
  default: {
    unchecked: 'border-slate-600/50 hover:border-blue-500/50',
    checked: 'bg-blue-500 border-blue-500',
    focus: 'focus:ring-blue-500/50'
  },
  success: {
    unchecked: 'border-slate-600/50 hover:border-green-500/50',
    checked: 'bg-green-500 border-green-500',
    focus: 'focus:ring-green-500/50'
  },
  warning: {
    unchecked: 'border-slate-600/50 hover:border-orange-500/50',
    checked: 'bg-orange-500 border-orange-500',
    focus: 'focus:ring-orange-500/50'
  },
  error: {
    unchecked: 'border-slate-600/50 hover:border-red-500/50',
    checked: 'bg-red-500 border-red-500',
    focus: 'focus:ring-red-500/50'
  }
} as const

interface ModernCheckboxProps {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  variant?: 'default' | 'success' | 'warning' | 'error'
}

export function ModernCheckbox({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
  variant = 'default'
}: ModernCheckboxProps) {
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
            relative flex items-center justify-center
            ${SIZE_CLASSES[size]}
            border-2 rounded-lg
            transition-all duration-200 cursor-pointer
            ${disabled 
              ? 'opacity-50 cursor-not-allowed bg-slate-700/50 border-slate-600/30' 
              : checked 
                ? `${currentVariant.checked} shadow-lg` 
                : `bg-slate-700/50 ${currentVariant.unchecked}`
            }
            ${!disabled ? `hover:scale-105 ${currentVariant.focus} focus-within:ring-2` : ''}
          `}
        >
          {checked && (
            <Check 
              className={`${ICON_SIZE_CLASSES[size]} text-white transition-all duration-200 ${
                checked ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
              }`} 
            />
          )}
        </label>
      </div>
      
      <div className="flex-1">
        <label 
          htmlFor={id}
          className={`block font-medium cursor-pointer transition-colors ${
            disabled ? 'text-slate-500' : 'text-white hover:text-blue-400'
          }`}
        >
          {label}
        </label>
        {description && (
          <p className={`text-sm mt-1 ${disabled ? 'text-slate-600' : 'text-slate-400'}`}>
            {description}
          </p>
        )}
      </div>
    </div>
  )
}
