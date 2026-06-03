'use client'

import { useState } from 'react'
import { Plus, X, Eye, Link, Mail, Phone, MapPin } from 'lucide-react'
import { SystemSettings } from '@/features/system-setting'

type FooterLinkItem = { name: string; href: string }
type FooterLinksMap = Record<string, FooterLinkItem[]>
type SocialLinksMap = Record<string, string>
type SettingEntry = { value?: unknown }

const FOOTER_CATEGORIES = ['Produk', 'Dukungan', 'Perusahaan', 'Legal'] as const

const SOCIAL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', icon: '', color: 'text-pink-400' },
  { key: 'twitter', label: 'Twitter', icon: '', color: 'text-blue-400' },
  { key: 'youtube', label: 'YouTube', icon: '', color: 'text-red-400' },
  { key: 'linkedin', label: 'LinkedIn', icon: '', color: 'text-blue-300' },
  { key: 'facebook', label: 'Facebook', icon: '', color: 'text-blue-500' }
] as const

function getSettingValue<T>(
  settings: Partial<SystemSettings>,
  formData: Record<string, unknown>,
  key: string,
  fallback: T
): T {
  const formValue = formData[key]
  if (formValue !== undefined) {
    return formValue as T
  }

  const settingsValue = (settings as Record<string, unknown>)[key]
  if (settingsValue === undefined) {
    return fallback
  }

  if (typeof settingsValue === 'object' && settingsValue !== null && 'value' in settingsValue) {
    const value = (settingsValue as SettingEntry).value
    return (value ?? fallback) as T
  }

  return settingsValue as T
}

interface FooterSettingsProps {
  settings: Partial<SystemSettings>
  onChange: (key: string, value: unknown) => void
  formData: Record<string, unknown>
}

export function FooterSettings({ settings, onChange, formData }: FooterSettingsProps) {
  const [previewMode, setPreviewMode] = useState(false)

  const getCurrentValue = <T,>(key: string, fallback: T): T => getSettingValue(settings, formData, key, fallback)
  const handleInputChange = (key: string, value: string) => onChange(key, value)

  const handleSocialLinksChange = (platform: string, url: string) => {
    const currentSocialLinks = getCurrentValue<SocialLinksMap>('social_links', {})
    const updatedSocialLinks = {
      ...currentSocialLinks,
      [platform]: url
    }
    onChange('social_links', updatedSocialLinks)
  }

  const handleFooterLinksChange = (category: string, links: FooterLinkItem[]) => {
    const currentFooterLinks = getCurrentValue<FooterLinksMap>('footer_links', {})
    const updatedFooterLinks = {
      ...currentFooterLinks,
      [category]: links
    }
    onChange('footer_links', updatedFooterLinks)
  }

  const addFooterLink = (category: string) => {
    const currentFooterLinks = getCurrentValue<FooterLinksMap>('footer_links', {})
    const currentCategoryLinks = currentFooterLinks[category] || []
    const updatedLinks = [...currentCategoryLinks, { name: '', href: '#' }]
    handleFooterLinksChange(category, updatedLinks)
  }

  const removeFooterLink = (category: string, index: number) => {
    const currentFooterLinks = getCurrentValue<FooterLinksMap>('footer_links', {})
    const currentCategoryLinks = currentFooterLinks[category] || []
    const updatedLinks = currentCategoryLinks.filter((_, i) => i !== index)
    handleFooterLinksChange(category, updatedLinks)
  }

  const updateFooterLink = (category: string, index: number, field: 'name' | 'href', value: string) => {
    const currentFooterLinks = getCurrentValue<FooterLinksMap>('footer_links', {})
    const currentCategoryLinks = currentFooterLinks[category] || []
    const updatedLinks = currentCategoryLinks.map((link, i) =>
      i === index ? { ...link, [field]: value } : link
    )
    handleFooterLinksChange(category, updatedLinks)
  }

  const socialLinks = getCurrentValue<SocialLinksMap>('social_links', {})
  const footerLinks = getCurrentValue<FooterLinksMap>('footer_links', {})

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-semibold text-white">Footer Configuration</h3>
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
        <div className="lg:col-span-2 space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Deskripsi Footer
          </label>
          <textarea
            value={getCurrentValue('footer_description', '')}
            onChange={(e) => handleInputChange('footer_description', e.target.value)}
            placeholder="Deskripsi singkat tentang platform..."
            rows={3}
            className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors resize-none"
          />
        </div>

        <div className="space-y-4">
          <h4 className="text-lg font-medium text-white flex items-center gap-2">
            <Phone className="w-5 h-5" />
            Informasi Kontak
          </h4>

          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Email
              </label>
              <input
                type="email"
                value={getCurrentValue('footer_contact_email', '')}
                onChange={(e) => handleInputChange('footer_contact_email', e.target.value)}
                placeholder="support@runcubesapps.id"
                className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Telepon
              </label>
              <input
                type="text"
                value={getCurrentValue('footer_contact_phone', '')}
                onChange={(e) => handleInputChange('footer_contact_phone', e.target.value)}
                placeholder="+62 812-3456-7890"
                className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Alamat
              </label>
              <input
                type="text"
                value={getCurrentValue('footer_contact_address', '')}
                onChange={(e) => handleInputChange('footer_contact_address', e.target.value)}
                placeholder="Jakarta, Indonesia"
                className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h4 className="text-lg font-medium text-white flex items-center gap-2">
            <Link className="w-5 h-5" />
            Social Media Links
          </h4>

          <div className="space-y-3">
            {SOCIAL_PLATFORMS.map((platform) => (
              <div key={platform.key}>
                <label className=" text-sm font-medium text-slate-300 mb-2 flex items-center gap-2">
                  <span className="text-lg">{platform.icon}</span>
                  {platform.label}
                </label>
                <input
                  type="url"
                  value={socialLinks[platform.key] || ''}
                  onChange={(e) => handleSocialLinksChange(platform.key, e.target.value)}
                  placeholder={`https://${platform.key}.com/yourpage`}
                  className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Copyright Text
          </label>
          <input
            type="text"
            value={getCurrentValue('footer_copyright', '')}
            onChange={(e) => handleInputChange('footer_copyright', e.target.value)}
            placeholder="© 2024 RuncubesApps. All rights reserved."
            className="w-full px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
          />
        </div>
      </div>

      <div className="space-y-4">
        <h4 className="text-lg font-medium text-white">Footer Navigation Links</h4>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {FOOTER_CATEGORIES.map((category) => (
            <div key={category} className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h5 className="font-medium text-white">{category}</h5>
                <button
                  onClick={() => addFooterLink(category)}
                  className="p-1 text-slate-400 hover:text-blue-400 transition-colors"
                  title="Add link"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                {(footerLinks[category] || []).map((link, index) => (
                  <div key={index} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={link.name}
                        onChange={(e) => updateFooterLink(category, index, 'name', e.target.value)}
                        placeholder="Link name"
                        className="flex-1 px-2 py-1 bg-slate-600/50 border border-slate-500/50 rounded text-white text-sm placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500/50"
                      />
                      <button
                        onClick={() => removeFooterLink(category, index)}
                        className="p-1 text-slate-400 hover:text-red-400 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={link.href}
                      onChange={(e) => updateFooterLink(category, index, 'href', e.target.value)}
                      placeholder="URL"
                      className="w-full px-2 py-1 bg-slate-600/50 border border-slate-500/50 rounded text-white text-sm placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500/50"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {previewMode && (
        <div className="mt-8 p-6 bg-slate-900/50 border border-slate-600/50 rounded-2xl">
          <h4 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Eye className="w-5 h-5" />
            Preview Footer
          </h4>

          <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6 mb-6">
              <div className="lg:col-span-2">
                <div className="flex items-center space-x-2 mb-4">
                  <span className="text-xl font-bold text-white">
                    {getCurrentValue('site_name', '') || 'RuncubesApps'}
                  </span>
                </div>
                <p className="text-white/70 text-sm leading-relaxed">
                  {getCurrentValue('footer_description', '') || 'Platform description...'}
                </p>

                <div className="mt-4 space-y-2 text-sm text-white/60">
                  {getCurrentValue('footer_contact_email', '') && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4" />
                      {getCurrentValue('footer_contact_email', '')}
                    </div>
                  )}
                  {getCurrentValue('footer_contact_phone', '') && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4" />
                      {getCurrentValue('footer_contact_phone', '')}
                    </div>
                  )}
                  {getCurrentValue('footer_contact_address', '') && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4" />
                      {getCurrentValue('footer_contact_address', '')}
                    </div>
                  )}
                </div>
              </div>

              {FOOTER_CATEGORIES.map((category) => (
                <div key={category}>
                  <h3 className="font-semibold text-white mb-3 text-blue-300">{category}</h3>
                  <ul className="space-y-2">
                    {(footerLinks[category] || []).map((link, index) => (
                      <li key={index}>
                        <span className="text-white/70 hover:text-blue-300 text-sm cursor-pointer">
                          {link.name || 'Link name'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-4 mb-6">
              {SOCIAL_PLATFORMS.map((platform) => {
                const url = socialLinks[platform.key]
                if (!url || url === '#') return null
                return (
                  <span key={platform.key} className={`${platform.color} text-sm`}>
                    {platform.icon} {platform.label}
                  </span>
                )
              })}
            </div>

            <div className="border-t border-white/10 pt-4">
              <div className="text-white/60 text-sm text-center">
                {getCurrentValue('footer_copyright', '') || 'Copyright text...'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
