'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Upload, X } from 'lucide-react'
import Image from 'next/image'
import { useUploadAvatar, useRemoveAvatar } from '@/features/profile'

const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024

const getInitials = (name: string) => {
  return name
    .split(' ')
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

interface AvatarUploadProps {
  currentAvatar?: string | null
  fullName: string
  onAvatarUpdate: (avatarUrl: string) => void
  disabled?: boolean
}

export function AvatarUpload({ currentAvatar, fullName, onAvatarUpdate, disabled = false }: AvatarUploadProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const objectUrlRef = useRef<string | null>(null)

  const uploadMutation = useUploadAvatar()
  const removeMutation = useRemoveAvatar()

  const uploading = uploadMutation.isPending || removeMutation.isPending

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
    }
  }, [])

  const resetFileInput = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [])

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file')
      resetFileInput()
      return
    }

    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      alert('File size must be less than 5MB')
      resetFileInput()
      return
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
    }

    const nextPreviewUrl = URL.createObjectURL(file)
    objectUrlRef.current = nextPreviewUrl
    setPreviewUrl(nextPreviewUrl)

    try {
      const avatarUrl = await uploadMutation.mutateAsync(file)
      onAvatarUpdate(avatarUrl)
      setPreviewUrl(null)
    } catch {
      setPreviewUrl(null)
    } finally {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
      resetFileInput()
    }
  }

  const handleRemoveAvatar = async () => {
    try {
      await removeMutation.mutateAsync()
      onAvatarUpdate('')
    } catch {
      return
    }
  }

  const displayAvatar = useMemo(() => previewUrl || currentAvatar, [previewUrl, currentAvatar])
  const initials = useMemo(() => getInitials(fullName || 'U'), [fullName])

  return (
    <div className="flex items-center gap-4">
      <div className="relative">
        {displayAvatar ? (
          <Image
            width={64}
            height={64}
            src={displayAvatar}
            alt="Profile avatar"
            className="w-16 h-16 rounded-full object-cover border-2 border-slate-600"
          />
        ) : (
          <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center border-2 border-slate-600">
            <span className="text-white font-bold text-lg">
              {initials}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={openFilePicker}
          disabled={disabled || uploading}
          className="absolute -bottom-1 -right-1 p-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors"
          title="Change avatar"
        >
          {uploading ? (
            <div className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <Camera className="w-3 h-3 text-white" />
          )}
        </button>

        {(currentAvatar || previewUrl) && !uploading && (
          <button
            type="button"
            onClick={handleRemoveAvatar}
            disabled={disabled}
            className="absolute -top-1 -right-1 p-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors"
            title="Remove avatar"
          >
            <X className="w-2 h-2 text-white" />
          </button>
        )}
      </div>

      <div className="flex-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openFilePicker}
            disabled={disabled || uploading}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors text-sm"
          >
            <Upload className="w-3 h-3" />
            {uploading ? 'Uploading...' : 'Upload Photo'}
          </button>

          {(currentAvatar || previewUrl) && (
            <button
              type="button"
              onClick={handleRemoveAvatar}
              disabled={disabled || uploading}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors text-sm"
            >
              Remove
            </button>
          )}
        </div>

        <p className="text-slate-400 text-xs mt-1">
          JPG, PNG or GIF. Max size 5MB.
        </p>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  )
}
