'use client'

import { useState } from 'react'
import { Eye } from 'lucide-react'
import { ImageUpload } from './ImageUpload'
import { toast } from 'sonner'
import Image from 'next/image'
import { SystemSettings } from '@/features/system-setting'
import { uploadBrandingImage } from '@/features/super-admin/api/fetchSettings'

type BrandingKey = 'site_name' | 'navbar_logo' | 'sidebar_logo' | 'favicon'

interface BrandingSettingsProps {
  settings: Partial<SystemSettings>
  onChange: (key: string, value: unknown) => void
  formData: Record<string, unknown>
}

function getSettingValue(settings: Partial<SystemSettings>, formData: Record<string, unknown>, key: string): string {
  const formValue = formData[key]
  if (typeof formValue === 'string') {
    return formValue
  }

  const settingsValue = (settings as Record<string, unknown>)[key]
  if (typeof settingsValue === 'string') {
    return settingsValue
  }

  if (typeof settingsValue === 'object' && settingsValue !== null && 'value' in settingsValue) {
    const value = (settingsValue as { value?: unknown }).value
    return typeof value === 'string' ? value : ''
  }

  return ''
}

export function BrandingSettings({ settings, onChange, formData }: BrandingSettingsProps) {
  const [previewMode, setPreviewMode] = useState(false)

  const getCurrentValue = (key: BrandingKey) => getSettingValue(settings, formData, key)

  const handleInputChange = (key: BrandingKey, value: string) => {
    onChange(key, value)
  }

  const brandingLabel = (key: Exclude<BrandingKey, 'site_name'>): string => {
    if (key === 'navbar_logo') return 'logo navbar'
    if (key === 'sidebar_logo') return 'logo sidebar'
    return 'favicon'
  }

  const handleImageUpload = async (key: Exclude<BrandingKey, 'site_name'>, file: File) => {
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('setting_key', key)
      formData.append('setting_type', 'image')

      const result = await uploadBrandingImage(formData)

      if (!result.success) {
        throw new Error(result.error || 'Upload failed')
      }

      onChange(key, result.data.file_path)
      toast.success(`${brandingLabel(key)} berhasil diupload!`)

      return result.data.file_path
    } catch (error) {
      console.error('Upload error:', error)
      toast.error((error instanceof Error ? error.message : String(error)) || `Gagal upload ${brandingLabel(key)}`)
      throw error
    }
  }

  const siteName = getCurrentValue('site_name') || 'RuncubesApps'
  const navbarLogo = getCurrentValue('navbar_logo')
  const sidebarLogo = getCurrentValue('sidebar_logo')
  const favicon = getCurrentValue('favicon')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-semibold text-white">Branding Settings</h3>
        <button
          onClick={() => setPreviewMode(!previewMode)}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition-colors ${previewMode
            ? 'bg-green-600/20 text-green-400 border border-green-500/30'
            : 'bg-slate-700/50 text-slate-300 hover:bg-slate-700'
            }`}
        >
          <Eye className="w-4 h-4" />
          {previewMode ? 'Exit Preview' : 'Preview Mode'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Nama Website/Aplikasi
          </label>
          <input
            type="text"
            value={getCurrentValue('site_name')}
            onChange={(e) => handleInputChange('site_name', e.target.value)}
            placeholder="RuncubesApps"
            className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
          />
          <p className="text-xs text-slate-400">
            Nama ini akan ditampilkan di navbar, sidebar, dan footer
          </p>
        </div>

        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Logo Navbar
          </label>
          <ImageUpload
            currentImage={navbarLogo}
            onUpload={(file) => handleImageUpload('navbar_logo', file)}
            acceptedTypes={['png', 'jpg', 'jpeg', 'svg', 'webp']}
            recommendedSize="200x50px"
            description="Logo yang ditampilkan di navigation bar"
          />
        </div>

        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Logo Sidebar
          </label>
          <ImageUpload
            currentImage={sidebarLogo}
            onUpload={(file) => handleImageUpload('sidebar_logo', file)}
            acceptedTypes={['png', 'jpg', 'jpeg', 'svg', 'webp']}
            recommendedSize="150x40px"
            description="Logo yang ditampilkan di sidebar dashboard"
          />
        </div>

        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Favicon
          </label>
          <ImageUpload
            currentImage={favicon}
            onUpload={(file) => handleImageUpload('favicon', file)}
            acceptedTypes={['ico', 'png']}
            recommendedSize="32x32px atau 16x16px"
            description="Icon yang ditampilkan di tab browser"
          />
        </div>
      </div>

      {previewMode && (
        <div className="mt-8 p-6 bg-slate-900/50 border border-slate-600/50 rounded-2xl">
          <h4 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Eye className="w-5 h-5" />
            Preview Branding
          </h4>

          <div className="space-y-6">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {navbarLogo && (
                    <Image
                      width={32}
                      height={32}
                      src={navbarLogo}
                      alt="Navbar Logo"
                      className="h-8 w-auto object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  )}
                  <span className="text-white font-semibold">
                    {siteName}
                  </span>
                </div>
                <div className="text-xs text-slate-400">Navbar Preview</div>
              </div>
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                {sidebarLogo && (
                  <Image
                    width={36}
                    height={36}
                    src={sidebarLogo}
                    alt="Sidebar Logo"
                    className="h-6 w-auto object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                  />
                )}
                <span className="text-white font-medium">
                  {siteName}
                </span>
              </div>
              <div className="text-xs text-slate-400">Sidebar Preview</div>
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
              <div className="flex items-center gap-3">
                {favicon && (
                  <Image
                    width={16}
                    height={16}
                    src={favicon}
                    alt="Favicon"
                    className="h-4 w-4 object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                  />
                )}
                <span className="text-white text-sm">
                  {siteName} - Tab Browser
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-2">Favicon Preview</div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
        <h5 className="text-blue-400 font-medium mb-2"> Tips Branding</h5>
        <ul className="text-sm text-blue-300 space-y-1">
          <li>• Gunakan logo dengan background transparan (PNG/SVG) untuk hasil terbaik</li>
          <li>• Pastikan logo terlihat jelas pada background gelap</li>
          <li>• Favicon sebaiknya berformat .ico untuk kompatibilitas maksimal</li>
          <li>• Nama website akan ditampilkan di seluruh aplikasi</li>
        </ul>
      </div>
    </div>
  )
}
