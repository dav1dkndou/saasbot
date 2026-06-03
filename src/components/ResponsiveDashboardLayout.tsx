'use client'

import { ReactNode } from 'react'

const ORIENTATION_CLASSES = {
  horizontal: 'flex flex-row items-center space-responsive',
  vertical: 'flex flex-col items-stretch space-responsive',
  responsive: 'flex flex-col sm:flex-row items-stretch sm:items-center space-responsive'
} as const

const BUTTON_VARIANT_CLASSES = {
  primary: 'bg-blue-600 hover:bg-blue-700 text-white',
  secondary: 'bg-slate-600 hover:bg-slate-700 text-white',
  danger: 'bg-red-600 hover:bg-red-700 text-white',
  success: 'bg-green-600 hover:bg-green-700 text-white',
  ghost: 'bg-transparent hover:bg-slate-700/50 text-white border border-slate-600'
} as const

const BUTTON_SIZE_CLASSES = {
  sm: 'px-3 py-2 text-sm',
  md: 'btn-responsive',
  lg: 'px-6 py-3 sm:px-8 sm:py-4 text-base sm:text-lg'
} as const

interface ResponsiveDashboardLayoutProps {
  children: ReactNode
  title?: string
  description?: string
  actions?: ReactNode
  className?: string
}

export function ResponsiveDashboardLayout({
  children,
  title,
  description,
  actions,
  className = ''
}: ResponsiveDashboardLayoutProps) {
  return (
    <div className={`min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 container-responsive safe-area-top safe-area-bottom ${className}`}>
      <div className="max-w-7xl mx-auto space-responsive py-4 sm:py-6 lg:py-8">
        {(title || description || actions) && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 lg:mb-8">
            {(title || description) && (
              <div className="min-w-0 flex-1">
                {title && (
                  <h1 className="text-xl sm:text-2xl lg:text-3xl xl:text-4xl font-bold bg-gradient-to-r from-white to-gray-300 bg-clip-text text-transparent">
                    {title}
                  </h1>
                )}
                {description && (
                  <p className="text-gray-400 mt-2 text-responsive-sm">
                    {description}
                  </p>
                )}
              </div>
            )}
            
            {actions && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center space-responsive">
                {actions}
              </div>
            )}
          </div>
        )}
        
        <div className="space-responsive">
          {children}
        </div>
      </div>
    </div>
  )
}

interface ResponsiveSectionProps {
  children: ReactNode
  title?: string
  description?: string
  className?: string
  contentClassName?: string
}

export function ResponsiveSection({
  children,
  title,
  description,
  className = '',
  contentClassName = ''
}: ResponsiveSectionProps) {
  return (
    <section className={`card-responsive bg-slate-800/50 border border-slate-600/30 ${className}`}>
      {(title || description) && (
        <div className="mb-4 sm:mb-6">
          {title && (
            <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-2">
              {title}
            </h2>
          )}
          {description && (
            <p className="text-white/60 text-responsive-sm">
              {description}
            </p>
          )}
        </div>
      )}
      
      <div className={contentClassName}>
        {children}
      </div>
    </section>
  )
}

interface ResponsiveButtonGroupProps {
  children: ReactNode
  className?: string
  orientation?: 'horizontal' | 'vertical' | 'responsive'
}

export function ResponsiveButtonGroup({
  children,
  className = '',
  orientation = 'responsive'
}: ResponsiveButtonGroupProps) {
  return (
    <div className={`${ORIENTATION_CLASSES[orientation]} ${className}`}>
      {children}
    </div>
  )
}

interface ResponsiveFormProps {
  children: ReactNode
  onSubmit?: (e: React.FormEvent) => void
  className?: string
}

export function ResponsiveForm({
  children,
  onSubmit,
  className = ''
}: ResponsiveFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className={`form-grid ${className}`}
    >
      {children}
    </form>
  )
}

interface ResponsiveFormFieldProps {
  children: ReactNode
  label?: string
  error?: string
  required?: boolean
  fullWidth?: boolean
  className?: string
}

export function ResponsiveFormField({
  children,
  label,
  error,
  required = false,
  fullWidth = false,
  className = ''
}: ResponsiveFormFieldProps) {
  return (
    <div className={`${fullWidth ? 'form-grid-full' : ''} ${className}`}>
      {label && (
        <label className="block text-white/80 text-responsive-sm font-medium mb-2">
          {label}
          {required && <span className="text-red-400 ml-1">*</span>}
        </label>
      )}
      
      {children}
      
      {error && (
        <p className="text-red-400 text-xs sm:text-sm mt-1">
          {error}
        </p>
      )}
    </div>
  )
}

interface ResponsiveInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean
}

export function ResponsiveInput({
  error = false,
  className = '',
  ...props
}: ResponsiveInputProps) {
  return (
    <input
      {...props}
      className={`
        w-full px-3 sm:px-4 py-2.5 sm:py-3
        bg-slate-700/50 border rounded-lg sm:rounded-xl
        text-white placeholder-white/40
        focus:outline-none focus:ring-2 focus:ring-blue-500/50
        transition-all duration-200
        text-responsive-sm
        touch-target
        ${error 
          ? 'border-red-500/50 focus:border-red-500 focus:ring-red-500/50' 
          : 'border-slate-600/50 focus:border-blue-500/50'
        }
        ${className}
      `}
    />
  )
}

interface ResponsiveTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean
}

export function ResponsiveTextarea({
  error = false,
  className = '',
  ...props
}: ResponsiveTextareaProps) {
  return (
    <textarea
      {...props}
      className={`
        w-full px-3 sm:px-4 py-2.5 sm:py-3
        bg-slate-700/50 border rounded-lg sm:rounded-xl
        text-white placeholder-white/40
        focus:outline-none focus:ring-2 focus:ring-blue-500/50
        transition-all duration-200
        text-responsive-sm
        resize-vertical
        min-h-[100px]
        ${error 
          ? 'border-red-500/50 focus:border-red-500 focus:ring-red-500/50' 
          : 'border-slate-600/50 focus:border-blue-500/50'
        }
        ${className}
      `}
    />
  )
}

interface ResponsiveButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
  icon?: ReactNode
}

export function ResponsiveButton({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}: ResponsiveButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`
        ${BUTTON_SIZE_CLASSES[size]}
        ${BUTTON_VARIANT_CLASSES[variant]}
        rounded-lg sm:rounded-xl
        font-medium
        transition-all duration-200
        disabled:opacity-50 disabled:cursor-not-allowed
        touch-target
        ${className}
      `}
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2">
          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          <span>Loading...</span>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2">
          {icon}
          {children}
        </div>
      )}
    </button>
  )
}
