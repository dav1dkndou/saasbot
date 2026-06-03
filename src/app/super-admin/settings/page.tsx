'use client'

import { useMemo, useState } from 'react'
import { Save, RefreshCw, XCircle, Palette, Home, FileText, Settings, CreditCard, type LucideIcon } from 'lucide-react'
import { useSuperAdminSettings } from '@/hooks/useSuperAdminSettings'
import { BrandingSettings, FooterSettings, GeneralSettings, LandingPageSettings, PaymentGatewaySettings } from '@/features/super-admin'
import { toast } from 'sonner'

type SettingsTabId = 'branding' | 'landing' | 'footer' | 'general' | 'payment'

type SettingsTab = {
  id: SettingsTabId
  label: string
  icon: LucideIcon
}

const tabs: SettingsTab[] = [
  { id: 'branding', label: 'Branding', icon: Palette },
  { id: 'landing', label: 'Landing Page', icon: Home },
  { id: 'footer', label: 'Footer', icon: FileText },
  { id: 'general', label: 'General', icon: Settings },
  { id: 'payment', label: 'Payment Gateway', icon: CreditCard }
]

export default function SystemSettingsPage() {
  const { settings, loading, error, refetch, updateSettings } = useSuperAdminSettings()
  const [activeTab, setActiveTab] = useState<SettingsTabId>('branding')
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<Record<string, unknown>>({})

  const handleSave = async () => {
    try {
      setSaving(true)
      const success = await updateSettings(formData)

      if (success) {
        toast.success('Pengaturan berhasil disimpan! Halaman akan di-refresh...', {
          duration: 2000
        })

        setFormData({})
        await refetch()

        setTimeout(() => {
          window.location.reload()
        }, 1000)
      } else {
        toast.error('Gagal menyimpan pengaturan')
      }
    } catch (error) {
      console.error('Error saving settings:', error)
      toast.error('Terjadi kesalahan saat menyimpan')
    } finally {
      setSaving(false)
    }
  }

  const handleFormChange = (key: string, value: unknown) => {
    setFormData(prev => ({
      ...prev,
      [key]: value
    }))
  }

  const hasChanges = useMemo(() => Object.keys(formData).length > 0, [formData])

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">System Settings</h1>
            <p className="text-slate-400">Kelola branding dan konfigurasi website</p>
          </div>
        </div>

        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8">
          <div className="flex items-center justify-center space-x-2">
            <RefreshCw className="w-5 h-5 text-blue-400 animate-spin" />
            <span className="text-white">Memuat pengaturan...</span>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">System Settings</h1>
            <p className="text-slate-400">Kelola branding dan konfigurasi website</p>
          </div>
        </div>

        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-8">
          <div className="text-center">
            <div className="text-red-400 text-lg mb-2 flex items-center gap-2">
              <XCircle className="w-5 h-5" />
              Error
            </div>
            <p className="text-red-300 mb-4">{error}</p>
            <button onClick={refetch} className="px-4 py-2 bg-red-500/20 text-red-300 rounded-xl hover:bg-red-500/30 transition-colors">
              Coba Lagi
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1 sm:mb-2">System Settings</h1>
          <p className="text-slate-400 text-sm sm:text-base">Kelola branding dan konfigurasi website</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
          <button onClick={refetch} disabled={loading} className="flex items-center justify-center gap-2 px-3 sm:px-4 py-2 bg-slate-700/50 text-slate-300 rounded-xl hover:bg-slate-700 transition-colors disabled:opacity-50 text-sm sm:text-base">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {hasChanges && (
            <button onClick={handleSave} disabled={saving} className="flex items-center justify-center gap-2 px-3 sm:px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 text-sm sm:text-base">
              <Save className={`w-4 h-4 ${saving ? 'animate-pulse' : ''}`} />
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          )}
        </div>
      </div>

      <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-2xl overflow-hidden">
        <div className="flex flex-col sm:flex-row border-b border-slate-700/50">
          {tabs.map(tab => {
            const Icon = tab.icon
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-2 px-4 sm:px-6 py-3 sm:py-4 text-sm sm:text-base font-medium transition-colors ${activeTab === tab.id ? 'bg-blue-600/20 text-blue-400 border-b-2 border-blue-400' : 'text-slate-400 hover:text-white hover:bg-slate-700/30'}`}>
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="p-4 sm:p-6">
          {activeTab === 'branding' && <BrandingSettings settings={settings} onChange={handleFormChange} formData={formData} />}

          {activeTab === 'landing' && <LandingPageSettings settings={settings} onFormChange={handleFormChange} formData={formData} />}

          {activeTab === 'footer' && <FooterSettings settings={settings} onChange={handleFormChange} formData={formData} />}

          {activeTab === 'general' && <GeneralSettings settings={settings} onChange={handleFormChange} formData={formData} />}

          {activeTab === 'payment' && <PaymentGatewaySettings settings={settings} onChange={handleFormChange} formData={formData} />}
        </div>
      </div>

      {hasChanges && (
        <div className="fixed bottom-4 right-4 bg-blue-600 text-white px-4 py-2 rounded-xl shadow-lg border border-blue-500/50 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-sm">
            <div className="w-2 h-2 bg-yellow-400 rounded-full animate-pulse"></div>
            {Object.keys(formData).length} perubahan belum disimpan
          </div>
        </div>
      )}
    </div>
  )
}
