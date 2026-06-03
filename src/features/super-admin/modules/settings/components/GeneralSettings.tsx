'use client'

import { useState } from 'react'
import { Eye, Palette, Search, Globe } from 'lucide-react'
import { SystemSettings } from '@/features/system-setting'

type SettingEntry = { value?: unknown }

const COLOR_PRESETS = [
  { name: 'Blue', value: '#3b82f6', bg: 'bg-blue-500' },
  { name: 'Purple', value: '#8b5cf6', bg: 'bg-purple-500' },
  { name: 'Green', value: '#10b981', bg: 'bg-green-500' },
  { name: 'Red', value: '#ef4444', bg: 'bg-red-500' },
  { name: 'Orange', value: '#f97316', bg: 'bg-orange-500' },
  { name: 'Pink', value: '#ec4899', bg: 'bg-pink-500' },
  { name: 'Indigo', value: '#6366f1', bg: 'bg-indigo-500' },
  { name: 'Teal', value: '#14b8a6', bg: 'bg-teal-500' }
] as const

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
    const value = (settingsValue as SettingEntry).value
    return typeof value === 'string' ? value : ''
  }

  return ''
}

interface GeneralSettingsProps {
  settings: Partial<SystemSettings>
  onChange: (key: string, value: unknown) => void
  formData: Record<string, unknown>
}

export function GeneralSettings({ settings, onChange, formData }: GeneralSettingsProps) {
  const [previewMode, setPreviewMode] = useState(false)

  const getCurrentValue = (key: string) => getSettingValue(settings, formData, key)

  const handleInputChange = (key: string, value: string) => onChange(key, value)

  const metaDescription = getCurrentValue('meta_description')
  const metaKeywords = getCurrentValue('meta_keywords')
  const primaryColor = getCurrentValue('primary_color')
  const secondaryColor = getCurrentValue('secondary_color')
  const siteName = getCurrentValue('site_name') || 'RuncubesApps'

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-semibold text-white">General Settings</h3>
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
        <div className="lg:col-span-2 space-y-4">
          <h4 className="text-lg font-medium text-white flex items-center gap-2">
            <Search className="w-5 h-5" />
            SEO Settings
          </h4>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-300">
                Meta Description
              </label>
              <textarea
                value={metaDescription}
                onChange={(e) => handleInputChange('meta_description', e.target.value)}
                placeholder="Deskripsi singkat untuk search engine..."
                rows={3}
                maxLength={160}
                className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors resize-none"
              />
              <div className="text-xs text-slate-400">
                {metaDescription.length}/160 karakter
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-300">
                Meta Keywords
              </label>
              <textarea
                value={metaKeywords}
                onChange={(e) => handleInputChange('meta_keywords', e.target.value)}
                placeholder="keyword1, keyword2, keyword3..."
                rows={3}
                className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors resize-none"
              />
              <div className="text-xs text-slate-400">
                Pisahkan dengan koma
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <h4 className="text-lg font-medium text-white flex items-center gap-2">
            <Palette className="w-5 h-5" />
            Theme Colors
          </h4>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-300">
                Primary Color
              </label>

              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => handleInputChange('primary_color', e.target.value)}
                    className="w-12 h-12 rounded-xl border-2 border-slate-600 bg-slate-700 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => handleInputChange('primary_color', e.target.value)}
                    placeholder="#3b82f6"
                    className="flex-1 px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      onClick={() => handleInputChange('primary_color', preset.value)}
                      className={`${preset.bg} h-8 rounded-lg border-2 transition-all hover:scale-105 ${primaryColor === preset.value
                        ? 'border-white shadow-lg'
                        : 'border-slate-600'
                        }`}
                      title={preset.name}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-300">
                Secondary Color
              </label>

              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={secondaryColor}
                    onChange={(e) => handleInputChange('secondary_color', e.target.value)}
                    className="w-12 h-12 rounded-xl border-2 border-slate-600 bg-slate-700 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={secondaryColor}
                    onChange={(e) => handleInputChange('secondary_color', e.target.value)}
                    placeholder="#8b5cf6"
                    className="flex-1 px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      onClick={() => handleInputChange('secondary_color', preset.value)}
                      className={`${preset.bg} h-8 rounded-lg border-2 transition-all hover:scale-105 ${secondaryColor === preset.value
                        ? 'border-white shadow-lg'
                        : 'border-slate-600'
                        }`}
                      title={preset.name}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {previewMode && (
        <div className="mt-8 p-6 bg-slate-900/50 border border-slate-600/50 rounded-2xl">
          <h4 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Eye className="w-5 h-5" />
            Preview General Settings
          </h4>

          <div className="space-y-6">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
              <h5 className="text-white font-medium mb-3 flex items-center gap-2">
                <Globe className="w-4 h-4" />
                SEO Preview
              </h5>

              <div className="bg-white rounded-lg p-4 text-black">
                <div className="text-blue-600 text-lg font-medium hover:underline cursor-pointer">
                  {siteName} - Platform Automasi Toko Digital
                </div>
                <div className="text-green-700 text-sm mt-1">
                  https://runcubes.obscuralab.online
                </div>
                <div className="text-gray-600 text-sm mt-2 leading-relaxed">
                  {metaDescription || 'Platform automasi toko digital dengan bot Telegram terdepan di Indonesia'}
                </div>
              </div>
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
              <h5 className="text-white font-medium mb-3 flex items-center gap-2">
                <Palette className="w-4 h-4" />
                Color Theme Preview
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="text-sm text-slate-300">Primary Color Usage:</div>
                  <div className="space-y-2">
                    <button
                      className="w-full px-4 py-2 rounded-xl text-white font-medium transition-colors"
                      style={{ backgroundColor: primaryColor }}
                    >
                      Primary Button
                    </button>
                    <div
                      className="w-full h-2 rounded-full"
                      style={{ backgroundColor: primaryColor }}
                    />
                    <div className="flex items-center gap-2">
                      <div
                        className="w-4 h-4 rounded-full"
                        style={{ backgroundColor: primaryColor }}
                      />
                      <span className="text-white text-sm">Active indicator</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-sm text-slate-300">Secondary Color Usage:</div>
                  <div className="space-y-2">
                    <button
                      className="w-full px-4 py-2 rounded-xl text-white font-medium transition-colors"
                      style={{ backgroundColor: secondaryColor }}
                    >
                      Secondary Button
                    </button>
                    <div
                      className="w-full h-2 rounded-full"
                      style={{ backgroundColor: secondaryColor }}
                    />
                    <div className="flex items-center gap-2">
                      <div
                        className="w-4 h-4 rounded-full"
                        style={{ backgroundColor: secondaryColor }}
                      />
                      <span className="text-white text-sm">Accent color</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
        <h5 className="text-blue-400 font-medium mb-2"> Tips General Settings</h5>
        <ul className="text-sm text-blue-300 space-y-1">
          <li>• Meta description sebaiknya 150-160 karakter untuk hasil optimal di search engine</li>
          <li>• Gunakan keywords yang relevan dan tidak berlebihan</li>
          <li>• Primary color akan digunakan untuk button utama dan elemen penting</li>
          <li>• Secondary color untuk aksen dan elemen pendukung</li>
          <li>• Pastikan kontras warna cukup untuk readability</li>
        </ul>
      </div>
    </div>
  )
}
