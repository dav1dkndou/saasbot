'use client';

import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { ModalPortal } from './Portal';

const SIZE_CLASSES = {
  sm: 'w-full max-w-sm sm:max-w-md',
  md: 'w-full max-w-md sm:max-w-lg lg:max-w-xl',
  lg: 'w-full max-w-lg sm:max-w-xl lg:max-w-2xl xl:max-w-3xl',
  xl: 'w-full max-w-xl sm:max-w-2xl lg:max-w-4xl xl:max-w-5xl',
  full: 'w-full h-full max-w-none max-h-none'
} as const;

const HEIGHT_CLASSES = {
  full: 'h-full',
  default: 'max-h-[95vh] sm:max-h-[90vh]'
} as const;

const PADDING_CLASSES = {
  full: 'p-0',
  default: 'p-4 sm:p-6 lg:p-8'
} as const;

const CONFIRM_VARIANT_CLASSES = {
  danger: 'bg-red-600 hover:bg-red-700 text-white',
  success: 'bg-green-600 hover:bg-green-700 text-white',
  primary: 'bg-blue-600 hover:bg-blue-700 text-white'
} as const;

interface ResponsiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  showCloseButton?: boolean;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  className?: string;
  contentClassName?: string;
  headerClassName?: string;
  footerContent?: React.ReactNode;
}

export function ResponsiveModal({ isOpen, onClose, title, children, size = 'md', showCloseButton = true, closeOnBackdrop = true, closeOnEscape = true, className = '', contentClassName = '', headerClassName = '', footerContent }: ResponsiveModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const previousOverflowRef = useRef<string>('');
  const previousPaddingRightRef = useRef<string>('');

  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscape) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscKey);
      previousOverflowRef.current = document.body.style.overflow;
      previousPaddingRightRef.current = document.body.style.paddingRight;
      document.body.style.overflow = 'hidden';
      document.body.style.paddingRight = '0px';
    }

    return () => {
      document.removeEventListener('keydown', handleEscKey);
      document.body.style.overflow = previousOverflowRef.current;
      document.body.style.paddingRight = previousPaddingRightRef.current;
    };
  }, [isOpen, closeOnEscape, onClose]);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (closeOnBackdrop && e.target === e.currentTarget) {
      onClose();
    }
  };

  const resolvedSizeClass = SIZE_CLASSES[size];
  const resolvedHeightClass = size === 'full' ? HEIGHT_CLASSES.full : HEIGHT_CLASSES.default;
  const resolvedPaddingClass = size === 'full' ? PADDING_CLASSES.full : PADDING_CLASSES.default;

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <AnimatePresence>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className={`fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center ${resolvedPaddingClass} ${className}`} onClick={handleBackdropClick}>
          <motion.div
            ref={modalRef}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.2, type: 'spring', damping: 25, stiffness: 300 }}
            className={`
              ${resolvedSizeClass} 
              ${resolvedHeightClass}
              bg-slate-800/95 backdrop-blur-md 
              border border-slate-600/50 
              rounded-xl sm:rounded-2xl 
              shadow-2xl 
              overflow-hidden 
              flex flex-col
              ${contentClassName}
            `}
            onClick={e => e.stopPropagation()}>
            {(title || showCloseButton) && (
              <div
                className={`
                flex items-center justify-between 
                p-4 sm:p-6 
                border-b border-slate-600/50 
                flex-shrink-0
                ${headerClassName}
              `}>
                {title && <h2 className="text-lg sm:text-xl font-bold text-white truncate pr-4">{title}</h2>}
                {showCloseButton && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="
                      p-1.5 sm:p-2 
                      text-white/60 hover:text-white 
                      hover:bg-slate-700/50 
                      rounded-lg sm:rounded-xl 
                      transition-all duration-200 
                      flex-shrink-0
                      touch-target
                    "
                    aria-label="Close modal">
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 scrollbar-thin">{children}</div>

            {footerContent && (
              <div
                className="
                p-4 sm:p-6 
                border-t border-slate-600/50 
                flex-shrink-0
                bg-slate-800/50
              ">
                {footerContent}
              </div>
            )}
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </ModalPortal>
  );
}

export function FormModal(props: ResponsiveModalProps) {
  return <ResponsiveModal {...props} contentClassName={`form-modal ${props.contentClassName || ''}`} headerClassName={`bg-slate-800/80 ${props.headerClassName || ''}`} />;
}

export function ConfirmModal({ isOpen, onClose, onConfirm, title = 'Konfirmasi', message, confirmText = 'Ya', cancelText = 'Batal', confirmVariant = 'danger' }: { isOpen: boolean; onClose: () => void; onConfirm: () => void; title?: string; message: string; confirmText?: string; cancelText?: string; confirmVariant?: 'danger' | 'primary' | 'success' }) {
  const confirmButtonClasses = CONFIRM_VARIANT_CLASSES[confirmVariant];

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footerContent={
        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="
              px-4 py-2 
              bg-slate-600 hover:bg-slate-700 
              text-white rounded-lg 
              transition-colors duration-200
              touch-target
            ">
            {cancelText}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`
              px-4 py-2 
              rounded-lg 
              transition-colors duration-200
              touch-target
              ${confirmButtonClasses}
            `}>
            {confirmText}
          </button>
        </div>
      }>
      <p className="text-white/80 text-sm sm:text-base leading-relaxed">{message}</p>
    </ResponsiveModal>
  );
}
