'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import { Upload, Image as ImageIcon, X } from 'lucide-react'
import { toast } from 'sonner'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { Database } from '@/lib/supabase'
import Image from 'next/image'
import { useUploadProductImage } from '@/features/products'

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
const IMAGE_FOLDER = 'products'
const IMAGE_ACCEPT = 'image/*'
const INVALID_IMAGE_TYPE_MESSAGE = 'File harus berupa gambar (JPG, PNG, GIF, WebP)'
const INVALID_IMAGE_SIZE_MESSAGE = 'Ukuran file maksimal 5MB'
const INVALID_SESSION_MESSAGE = 'Sesi tidak valid, silakan login ulang'
const REMOVE_IMAGE_SUCCESS_MESSAGE = 'Gambar dihapus'

const normalizeDisplayImage = (previewUrl: string | null, currentImage?: string | null) => previewUrl || currentImage || null

interface ProductImageUploadProps {
  currentImage?: string | null
  onImageUpdate: (imageUrl: string) => void
  disabled?: boolean
  className?: string
}

export function ProductImageUpload({
  currentImage,
  onImageUpdate,
  disabled = false,
  className = '',
}: ProductImageUploadProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const uploadMutation = useUploadProductImage()
  const uploading = uploadMutation.isPending
  const interactionDisabled = disabled || uploading

  const validateFile = (file: File): string | null => {
    if (!file.type.startsWith('image/')) {
      return INVALID_IMAGE_TYPE_MESSAGE
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return INVALID_IMAGE_SIZE_MESSAGE
    }

    return null
  }

  const resetFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearPreview = () => {
    setPreviewUrl(null)
  }

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    const validationError = validateFile(file)
    if (validationError) {
      toast.error(validationError)
      resetFileInput()
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewUrl(reader.result)
      }
    }
    reader.readAsDataURL(file)

    void uploadImage(file)
  }

  const uploadImage = async (file: File) => {
    try {
      const supabase = createClientComponentClient<Database>()
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()

      if (sessionError) {
        toast.error('Error getting session: ' + sessionError.message)
        clearPreview()
        resetFileInput()
        return
      }

      if (!session?.access_token) {
        toast.error(INVALID_SESSION_MESSAGE)
        clearPreview()
        resetFileInput()
        return
      }

      const result = await uploadMutation.mutateAsync({
        file,
        folder: IMAGE_FOLDER,
        accessToken: session.access_token,
      })

      if (result.success && result.url) {
        onImageUpdate(result.url)
        clearPreview()
      } else {
        clearPreview()
        resetFileInput()
      }
    } catch {
      clearPreview()
      resetFileInput()
    }
  }

  const handleRemoveImage = () => {
    onImageUpdate('')
    clearPreview()
    resetFileInput()
    toast.success(REMOVE_IMAGE_SUCCESS_MESSAGE)
  }

  const displayImage = normalizeDisplayImage(previewUrl, currentImage)

  const openFilePicker = () => {
    if (!interactionDisabled) {
      fileInputRef.current?.click()
    }
  }

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="relative">
        {displayImage ? (
          <div className="relative w-full h-48 bg-slate-700 rounded-xl overflow-hidden border border-slate-600">
            <Image
              fill
              src={displayImage}
              alt="Product preview"
              className="w-full h-full object-cover"
            />

            <div className="absolute inset-0 bg-black/0 hover:bg-black/30 transition-colors duration-200 flex items-center justify-center opacity-0 hover:opacity-100">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={openFilePicker}
                  disabled={interactionDisabled}
                  className="p-2 bg-blue-600/80 hover:bg-blue-700/80 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors"
                  title="Ganti gambar"
                >
                  <Upload className="w-4 h-4 text-white" />
                </button>

                <button
                  type="button"
                  onClick={handleRemoveImage}
                  disabled={interactionDisabled}
                  className="p-2 bg-red-600/80 hover:bg-red-700/80 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors"
                  title="Hapus gambar"
                >
                  <X className="w-4 h-4 text-white" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            onClick={openFilePicker}
            className="w-full h-48 bg-slate-700/50 border-2 border-dashed border-slate-600 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-slate-700/70 transition-colors duration-200"
          >
            <ImageIcon className="w-12 h-12 text-slate-400 mb-3" />
            <p className="text-slate-300 font-medium mb-1">Upload Gambar Produk</p>
            <p className="text-slate-400 text-sm text-center px-4">
              Klik untuk memilih atau drag & drop
              <br />
              JPG, PNG, GIF, WebP (Max 5MB)
            </p>
          </div>
        )}

        {uploading && (
          <div className="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <p className="text-white text-sm">Mengupload gambar...</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={openFilePicker}
          disabled={interactionDisabled}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors text-sm"
        >
          <Upload className="w-4 h-4" />
          {uploading ? 'Mengupload...' : (displayImage ? 'Ganti Gambar' : 'Upload Gambar')}
        </button>

        {displayImage && !uploading && (
          <button
            type="button"
            onClick={handleRemoveImage}
            disabled={disabled}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors text-sm"
          >
            Hapus Gambar
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        onChange={handleFileSelect}
        disabled={interactionDisabled}
        className="hidden"
      />
    </div>
  )
}