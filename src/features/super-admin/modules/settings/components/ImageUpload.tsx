'use client'

import { type ChangeEvent, type DragEvent, useCallback, useRef, useState } from 'react'
import { Upload, X, AlertCircle, Check } from 'lucide-react'
import { toast } from 'sonner'
import Image from 'next/image'

interface ImageUploadProps {
  currentImage?: string
  onUpload: (file: File) => Promise<string>
  acceptedTypes: string[]
  recommendedSize?: string
  description?: string
  maxSizeMB?: number
}

export function ImageUpload({
  currentImage,
  onUpload,
  acceptedTypes,
  recommendedSize,
  description,
  maxSizeMB = 5
}: ImageUploadProps) {
  const [dragActive, setDragActive] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const validateFile = useCallback((file: File): string | null => {
    const fileExtension = file.name.split('.').pop()?.toLowerCase()
    if (!fileExtension || !acceptedTypes.includes(fileExtension)) {
      return `File type not supported. Accepted types: ${acceptedTypes.join(', ')}`
    }

    const maxSizeBytes = maxSizeMB * 1024 * 1024
    if (file.size > maxSizeBytes) {
      return `File too large. Maximum size: ${maxSizeMB}MB`
    }

    return null
  }, [acceptedTypes, maxSizeMB])

  const handleFile = useCallback(async (file: File) => {
    const error = validateFile(file)
    if (error) {
      toast.error(error)
      return
    }

    try {
      setUploading(true)

      const reader = new FileReader()
      reader.onload = (e) => {
        setPreview(e.target?.result as string)
      }
      reader.readAsDataURL(file)

      await onUpload(file)
    } catch (error) {
      console.error('Upload error:', error)
      setPreview(null)
    } finally {
      setUploading(false)
    }
  }, [onUpload, validateFile])

  const handleDrag = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }, [])

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0])
    }
  }, [handleFile])

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0])
    }
  }

  const clearPreview = () => {
    setPreview(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const displayImage = preview || currentImage

  return (
    <div className="space-y-3">
      {displayImage && (
        <div className="relative group">
          <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-slate-300">
                {preview ? 'Preview' : 'Current Image'}
              </span>
              {preview && (
                <button
                  onClick={clearPreview}
                  className="p-1 text-slate-400 hover:text-red-400 transition-colors"
                  title="Clear preview"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-center bg-slate-800/50 rounded-lg p-4 min-h-[80px]">
              <Image
                width={128}
                height={128}
                src={displayImage}
                alt="Preview"
                className="max-h-16 max-w-full object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            </div>

            {preview && (
              <div className="mt-2 text-xs text-green-400 flex items-center gap-1">
                <Check className="w-3 h-3" />
                Ready to save
              </div>
            )}
          </div>
        </div>
      )}

      <div
        className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer ${dragActive
          ? 'border-blue-500 bg-blue-500/10'
          : 'border-slate-600 hover:border-slate-500 hover:bg-slate-700/20'
          } ${uploading ? 'opacity-50 pointer-events-none' : ''}`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={acceptedTypes.map(type => `.${type}`).join(',')}
          onChange={handleFileInput}
          className="hidden"
          disabled={uploading}
        />

        <div className="space-y-3">
          <div className="flex justify-center">
            <Upload className={`w-8 h-8 text-slate-400 ${uploading ? 'animate-pulse' : ''}`} />
          </div>

          <div>
            <h4 className="text-white font-medium mb-1">
              {uploading ? 'Uploading...' : 'Upload Image'}
            </h4>
            <p className="text-slate-400 text-sm">
              Drag & drop atau klik untuk pilih file
            </p>
          </div>

          <div className="text-xs text-slate-500 space-y-1">
            <div>Accepted: {acceptedTypes.join(', ').toUpperCase()}</div>
            <div>Max size: {maxSizeMB}MB</div>
            {recommendedSize && <div>Recommended: {recommendedSize}</div>}
          </div>
        </div>
      </div>

      {description && (
        <p className="text-xs text-slate-400 flex items-start gap-2">
          <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
          {description}
        </p>
      )}

      {uploading && (
        <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3">
          <div className="flex items-center gap-2 text-blue-400 text-sm">
            <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin"></div>
            Uploading image...
          </div>
        </div>
      )}

      <div className="bg-slate-700/20 border border-slate-600/30 rounded-lg p-3">
        <h6 className="text-slate-300 text-xs font-medium mb-1"> Tips:</h6>
        <ul className="text-xs text-slate-400 space-y-0.5">
          <li>• Gunakan background transparan untuk hasil terbaik</li>
          <li>• Pastikan image terlihat jelas pada background gelap</li>
          {recommendedSize && <li>• Ukuran optimal: {recommendedSize}</li>}
        </ul>
      </div>
    </div>
  )
}
