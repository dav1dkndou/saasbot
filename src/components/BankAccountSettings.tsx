'use client'

import { useEffect, useMemo, useState } from 'react'
import { Building2, CreditCard, User, Edit3, Save, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useBankAccountStatus, useUpdateBankAccount } from '@/features/bank-account'

const POPULAR_BANKS = [
  'BCA (Bank Central Asia)',
  'BRI (Bank Rakyat Indonesia)',
  'BNI (Bank Negara Indonesia)',
  'Mandiri',
  'CIMB Niaga',
  'Danamon',
  'Permata Bank',
  'BTPN',
  'Bank Syariah Indonesia (BSI)',
  'Maybank Indonesia'
] as const

const OTHER_BANK_VALUE = 'other'

const toLowerTrimmed = (value: string) => value.trim().toLowerCase()

const isKnownBank = (bankName: string) => POPULAR_BANKS.includes(bankName as (typeof POPULAR_BANKS)[number])

const normalizeBankSelection = (bankName: string) => {
  if (!bankName) {
    return {
      selectedBank: '',
      customBankName: ''
    }
  }

  if (isKnownBank(bankName)) {
    return {
      selectedBank: bankName,
      customBankName: ''
    }
  }

  return {
    selectedBank: OTHER_BANK_VALUE,
    customBankName: bankName
  }
}

interface BankAccountSettingsProps {
  userFullName: string
}

export default function BankAccountSettings({ userFullName }: BankAccountSettingsProps) {
  const { data: bankData, loading, error: loadError, refetch } = useBankAccountStatus()
  const updateBankMutation = useUpdateBankAccount()

  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [formData, setFormData] = useState({
    selectedBank: '',
    customBankName: '',
    accountNumber: '',
    accountName: userFullName
  })

  useEffect(() => {
    if (bankData?.completed) {
      const normalizedBank = normalizeBankSelection(bankData.bankName || '')
      setFormData({
        selectedBank: normalizedBank.selectedBank,
        customBankName: normalizedBank.customBankName,
        accountNumber: bankData.accountNumber || '',
        accountName: bankData.accountName || userFullName
      })
    }
  }, [bankData, userFullName])

  const handleEdit = () => {
    setEditing(true)
    setError('')
    setSuccess('')
  }

  const handleCancel = () => {
    setEditing(false)
    setError('')

    if (bankData) {
      const normalizedBank = normalizeBankSelection(bankData.bankName || '')
      setFormData({
        selectedBank: normalizedBank.selectedBank,
        customBankName: normalizedBank.customBankName,
        accountNumber: bankData.accountNumber || '',
        accountName: bankData.accountName || userFullName
      })
    }
  }

  const bankNameToSave = useMemo(() => {
    if (formData.selectedBank === OTHER_BANK_VALUE) {
      return formData.customBankName.trim()
    }

    return formData.selectedBank.trim()
  }, [formData.selectedBank, formData.customBankName])

  const canSave = useMemo(
    () => Boolean(bankNameToSave && formData.accountNumber.trim() && formData.accountName.trim()),
    [bankNameToSave, formData.accountNumber, formData.accountName]
  )

  const handleSave = async () => {
    setError('')
    setSuccess('')

    if (!bankNameToSave || !formData.accountNumber.trim() || !formData.accountName.trim()) {
      setError('Semua field wajib diisi')
      return
    }

    if (toLowerTrimmed(formData.accountName) !== toLowerTrimmed(userFullName)) {
      setError(`Nama pemegang rekening harus sama dengan nama lengkap Anda: ${userFullName}`)
      return
    }

    if (!/^\d+$/.test(formData.accountNumber.trim())) {
      setError('Nomor rekening hanya boleh berisi angka')
      return
    }

    if (formData.accountNumber.trim().length < 8) {
      setError('Nomor rekening minimal 8 digit')
      return
    }

    try {
      await updateBankMutation.mutateAsync({
        bankName: bankNameToSave,
        accountNumber: formData.accountNumber.trim(),
        accountName: formData.accountName.trim(),
      })

      setSuccess('Data rekening bank berhasil diupdate')
      setEditing(false)
      await refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengupdate data rekening')
    }
  }

  const handleInputChange = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (error) setError('')
  }

  if (loading) {
    return (
      <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-6">
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
          <span className="ml-3 text-white">Memuat data rekening...</span>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-6">
        <div className="text-center py-8">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-2" />
          <p className="text-red-400">Gagal memuat data rekening bank</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-xl font-semibold text-white flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Rekening Bank
          </h3>
          <p className="text-slate-400 text-sm mt-1">
            Data rekening untuk withdrawal
          </p>
        </div>

        {bankData?.completed && !editing && (
          <button
            onClick={handleEdit}
            className="flex items-center gap-2 px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-medium transition-colors"
          >
            <Edit3 className="w-4 h-4" />
            Edit
          </button>
        )}
      </div>

      {success && (
        <div className="mb-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
          <p className="text-green-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {success}
          </p>
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
          <p className="text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {error}
          </p>
        </div>
      )}

      {!bankData?.completed ? (
        <div className="text-center py-8">
          <div className="w-16 h-16 bg-orange-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-orange-400" />
          </div>
          <h4 className="text-white font-medium mb-2">Belum Ada Data Rekening</h4>
          <p className="text-slate-400 text-sm">
            Silakan lengkapi onboarding untuk menambah data rekening bank
          </p>
        </div>
      ) : editing ? (
        <div className="space-y-4">
          <div>
            <label className="block text-white font-medium mb-2">
              <Building2 className="w-4 h-4 inline mr-2" />
              Nama Bank
            </label>
            <select
              value={formData.selectedBank}
              onChange={(e) => {
                const selectedValue = e.target.value
                handleInputChange('selectedBank', selectedValue)
                if (selectedValue !== OTHER_BANK_VALUE && formData.customBankName) {
                  handleInputChange('customBankName', '')
                }
              }}
              className="w-full rounded-xl bg-slate-700 border border-slate-600 px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
            >
              <option value="">Pilih Bank</option>
              {POPULAR_BANKS.map((bank) => (
                <option key={bank} value={bank}>{bank}</option>
              ))}
              <option value={OTHER_BANK_VALUE}>Bank Lainnya</option>
            </select>

            {formData.selectedBank === OTHER_BANK_VALUE && (
              <input
                type="text"
                placeholder="Masukkan nama bank"
                value={formData.customBankName}
                onChange={(e) => handleInputChange('customBankName', e.target.value)}
                className="w-full rounded-xl bg-slate-700 border border-slate-600 px-4 py-3 text-white placeholder-slate-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors mt-2"
              />
            )}
          </div>

          <div>
            <label className="block text-white font-medium mb-2">
              <CreditCard className="w-4 h-4 inline mr-2" />
              Nomor Rekening
            </label>
            <input
              type="text"
              value={formData.accountNumber}
              onChange={(e) => handleInputChange('accountNumber', e.target.value.replace(/\D/g, ''))}
              placeholder="Contoh: 1234567890"
              className="w-full rounded-xl bg-slate-700 border border-slate-600 px-4 py-3 text-white placeholder-slate-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
            />
          </div>

          <div>
            <label className="block text-white font-medium mb-2">
              <User className="w-4 h-4 inline mr-2" />
              Nama Pemegang Rekening
            </label>
            <input
              type="text"
              value={formData.accountName}
              onChange={(e) => handleInputChange('accountName', e.target.value)}
              placeholder={userFullName}
              className="w-full rounded-xl bg-slate-700 border border-slate-600 px-4 py-3 text-white placeholder-slate-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
            />
            <p className="text-slate-400 text-sm mt-2">
              Harus sama persis dengan nama lengkap: <span className="text-white font-medium">{userFullName}</span>
            </p>
          </div>

          <div className="flex gap-3 pt-4">
            <button
              onClick={handleCancel}
              disabled={updateBankMutation.isPending}
              className="flex-1 px-4 py-3 bg-slate-600 hover:bg-slate-500 text-white rounded-xl font-medium transition-colors disabled:opacity-50"
            >
              Batal
            </button>
            <button
              onClick={handleSave}
              disabled={updateBankMutation.isPending || !canSave}
              className="flex-1 px-4 py-3 bg-blue-500 hover:bg-blue-600 disabled:bg-slate-600 disabled:text-slate-400 text-white rounded-xl font-medium transition-colors flex items-center justify-center gap-2"
            >
              {updateBankMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Simpan
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Building2 className="w-4 h-4 text-blue-400" />
                <span className="text-slate-400 text-sm">Bank</span>
              </div>
              <div className="text-white font-medium">{bankData.bankName}</div>
            </div>

            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <CreditCard className="w-4 h-4 text-green-400" />
                <span className="text-slate-400 text-sm">Nomor Rekening</span>
              </div>
              <div className="text-white font-medium font-mono">{bankData.accountNumber}</div>
            </div>

            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <User className="w-4 h-4 text-purple-400" />
                <span className="text-slate-400 text-sm">Nama Pemegang</span>
              </div>
              <div className="text-white font-medium">{bankData.accountName}</div>
            </div>
          </div>

          <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {bankData.verified ? (
                  <CheckCircle2 className="w-5 h-5 text-green-400" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-orange-400" />
                )}
                <div>
                  <div className="text-white font-medium">
                    Status Verifikasi
                  </div>
                  <div className={`text-sm ${bankData.verified ? 'text-green-400' : 'text-orange-400'}`}>
                    {bankData.verified ? 'Terverifikasi' : 'Menunggu Verifikasi'}
                  </div>
                </div>
              </div>

              {!bankData.verified && (
                <div className="text-right">
                  <div className="text-slate-400 text-xs">
                    Rekening akan diverifikasi oleh admin
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
