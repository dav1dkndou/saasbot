'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Building2, CreditCard, User, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'
import { useOnboardingBankAccount, useUpdateProfileName } from '@/features/bank-account'

const OTHER_BANK_VALUE = 'other'
const SUCCESS_REDIRECT_DELAY_MS = 2000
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

interface OnboardingBankModalProps {
  isOpen: boolean
  userFullName: string
  onSuccess: () => void
}

interface BankFormData {
  bankName: string
  accountNumber: string
  accountName: string
}

export default function OnboardingBankModal({
  isOpen,
  userFullName,
  onSuccess
}: OnboardingBankModalProps) {
  const successRedirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [formData, setFormData] = useState<BankFormData>({
    bankName: '',
    accountNumber: '',
    accountName: userFullName
  })

  const [customBankName, setCustomBankName] = useState('')
  const [isEditingProfileName, setIsEditingProfileName] = useState(false)
  const [newProfileName, setNewProfileName] = useState(userFullName)
  const [errors, setErrors] = useState<Partial<BankFormData>>({})
  const [submitError, setSubmitError] = useState('')
  const [currentStep, setCurrentStep] = useState(1)

  const onboardingMutation = useOnboardingBankAccount()
  const updateProfileMutation = useUpdateProfileName()

  const isSubmitting = onboardingMutation.isPending || updateProfileMutation.isPending

  const resolvedBankName = useMemo(
    () => (formData.bankName === OTHER_BANK_VALUE ? customBankName.trim() : formData.bankName.trim()),
    [formData.bankName, customBankName]
  )

  const canGoToStepTwo = useMemo(
    () => Boolean(resolvedBankName && formData.accountNumber.trim()),
    [resolvedBankName, formData.accountNumber]
  )

  useEffect(() => {
    if (isOpen) {
      setFormData({
        bankName: '',
        accountNumber: '',
        accountName: userFullName
      })
      setCustomBankName('')
      setIsEditingProfileName(false)
      setNewProfileName(userFullName)
      setErrors({})
      setSubmitError('')
      setCurrentStep(1)
    }
  }, [isOpen, userFullName])

  useEffect(() => {
    return () => {
      if (successRedirectTimerRef.current) {
        clearTimeout(successRedirectTimerRef.current)
      }
    }
  }, [])

  const validateForm = (): boolean => {
    const newErrors: Partial<BankFormData> = {}
    const finalBankName = resolvedBankName

    if (!finalBankName) {
      newErrors.bankName = 'Nama bank wajib dipilih atau diisi'
    } else if (formData.bankName === OTHER_BANK_VALUE && finalBankName.length < 3) {
      newErrors.bankName = 'Nama bank minimal 3 karakter'
    }

    if (!formData.accountNumber.trim()) {
      newErrors.accountNumber = 'Nomor rekening wajib diisi'
    } else if (!/^\d+$/.test(formData.accountNumber.trim())) {
      newErrors.accountNumber = 'Nomor rekening hanya boleh berisi angka'
    } else if (formData.accountNumber.trim().length < 8) {
      newErrors.accountNumber = 'Nomor rekening minimal 8 digit'
    }

    const expectedName = isEditingProfileName ? newProfileName.trim() : userFullName

    if (!formData.accountName.trim()) {
      newErrors.accountName = 'Nama pemegang rekening wajib diisi'
    } else if (formData.accountName.trim().toLowerCase() !== expectedName.toLowerCase()) {
      newErrors.accountName = `Nama pemegang rekening harus sama dengan: ${expectedName}`
    }

    if (isEditingProfileName) {
      if (!newProfileName.trim()) {
        newErrors.accountName = 'Nama lengkap baru wajib diisi'
      } else if (newProfileName.trim().length < 3) {
        newErrors.accountName = 'Nama lengkap minimal 3 karakter'
      }
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!validateForm()) return

    setSubmitError('')

    try {
      if (isEditingProfileName && newProfileName.trim() !== userFullName) {
        await updateProfileMutation.mutateAsync(newProfileName.trim())
      }

      await onboardingMutation.mutateAsync({
        bankName: resolvedBankName,
        accountNumber: formData.accountNumber.trim(),
        accountName: formData.accountName.trim(),
      })

      setCurrentStep(3)
      successRedirectTimerRef.current = setTimeout(() => {
        onSuccess()
      }, SUCCESS_REDIRECT_DELAY_MS)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba lagi.')
    }
  }

  const handleInputChange = (field: keyof BankFormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: undefined }))
    }
    if (submitError) setSubmitError('')
  }

  const nextStep = () => {
    if (currentStep === 1) {
      const newErrors: Partial<BankFormData> = {}
      if (!resolvedBankName) {
        newErrors.bankName = 'Nama bank wajib dipilih'
      } else if (formData.bankName === OTHER_BANK_VALUE && resolvedBankName.length < 3) {
        newErrors.bankName = 'Nama bank minimal 3 karakter'
      }
      if (!formData.accountNumber.trim()) {
        newErrors.accountNumber = 'Nomor rekening wajib diisi'
      } else if (!/^\d+$/.test(formData.accountNumber.trim())) {
        newErrors.accountNumber = 'Nomor rekening hanya boleh berisi angka'
      } else if (formData.accountNumber.trim().length < 8) {
        newErrors.accountNumber = 'Nomor rekening minimal 8 digit'
      }

      setErrors(newErrors)
      if (Object.keys(newErrors).length === 0) {
        setCurrentStep(2)
      }
    }
  }

  const prevStep = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1)
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={(e) => e.preventDefault()}
    >
      <div
        className="bg-slate-900 rounded-2xl border border-slate-700/50 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-slate-900 border-b border-slate-700/50 p-6 z-10">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-white">
                 Setup Rekening Bank
              </h2>
              <p className="text-slate-400 text-sm mt-1">
                Wajib diisi sebelum menggunakan semua fitur
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${currentStep >= 1 ? 'bg-blue-500 text-white' : 'bg-slate-700 text-slate-400'}`}>
                1
              </div>
              <div className={`w-4 h-0.5 ${currentStep >= 2 ? 'bg-blue-500' : 'bg-slate-700'}`} />
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${currentStep >= 2 ? 'bg-blue-500 text-white' : 'bg-slate-700 text-slate-400'}`}>
                2
              </div>
              <div className={`w-4 h-0.5 ${currentStep >= 3 ? 'bg-green-500' : 'bg-slate-700'}`} />
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${currentStep >= 3 ? 'bg-green-500 text-white' : 'bg-slate-700 text-slate-400'}`}>
                3
              </div>
            </div>
          </div>
        </div>

        <div className="p-6">
          {currentStep === 1 && (
            <div className="space-y-6">
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Building2 className="w-8 h-8 text-blue-400" />
                </div>
                <h3 className="text-xl font-semibold text-white mb-2">
                  Informasi Bank & Rekening
                </h3>
                <p className="text-slate-400">
                  Data ini akan digunakan untuk proses withdrawal
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-white font-medium mb-2">
                    <Building2 className="w-4 h-4 inline mr-2" />
                    Nama Bank
                  </label>
                  <select
                    value={formData.bankName}
                    onChange={(e) => handleInputChange('bankName', e.target.value)}
                    className={`w-full rounded-xl bg-slate-800 border px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors ${errors.bankName ? 'border-red-500' : 'border-slate-600'}`}
                  >
                    <option value="">Pilih Bank</option>
                    {POPULAR_BANKS.map((bank) => (
                      <option key={bank} value={bank}>{bank}</option>
                    ))}
                    <option value={OTHER_BANK_VALUE}>Bank Lainnya</option>
                  </select>

                  {formData.bankName === OTHER_BANK_VALUE && (
                    <input
                      type="text"
                      placeholder="Masukkan nama bank"
                      value={customBankName}
                      onChange={(e) => {
                        setCustomBankName(e.target.value)
                        if (errors.bankName) {
                          setErrors((prev) => ({ ...prev, bankName: undefined }))
                        }
                      }}
                      className="w-full rounded-xl bg-slate-800 border border-slate-600 px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors mt-2"
                    />
                  )}

                  {errors.bankName && (
                    <p className="text-red-400 text-sm mt-2 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      {errors.bankName}
                    </p>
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
                    className={`w-full rounded-xl bg-slate-800 border px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors ${errors.accountNumber ? 'border-red-500' : 'border-slate-600'}`}
                  />
                  {errors.accountNumber && (
                    <p className="text-red-400 text-sm mt-2 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      {errors.accountNumber}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={nextStep}
                  disabled={!canGoToStepTwo}
                  className="bg-blue-500 hover:bg-blue-600 disabled:bg-slate-700 disabled:text-slate-400 text-white px-6 py-3 rounded-xl font-medium transition-colors"
                >
                  Lanjutkan
                </button>
              </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="space-y-6">
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-purple-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                  <User className="w-8 h-8 text-purple-400" />
                </div>
                <h3 className="text-xl font-semibold text-white mb-2">
                  Verifikasi Nama Pemegang
                </h3>
                <p className="text-slate-400">
                  Pastikan nama pemegang rekening sesuai dengan nama lengkap Anda
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isEditingProfileName}
                      onChange={(e) => {
                        setIsEditingProfileName(e.target.checked)
                        if (!e.target.checked) {
                          setNewProfileName(userFullName)
                          setFormData(prev => ({ ...prev, accountName: userFullName }))
                        }
                      }}
                      className="mt-1 w-4 h-4 rounded border-blue-500/50 bg-slate-800 text-blue-500 focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex-1">
                      <span className="text-white font-medium block">
                        Nama saya salah saat registrasi
                      </span>
                      <span className="text-slate-400 text-sm">
                        Centang jika nama Anda salah dan ingin mengubahnya
                      </span>
                    </div>
                  </label>

                  {isEditingProfileName && (
                    <div className="mt-4">
                      <label className="block text-white font-medium mb-2">
                        Nama Lengkap Baru
                      </label>
                      <input
                        type="text"
                        value={newProfileName}
                        onChange={(e) => {
                          setNewProfileName(e.target.value)
                          setFormData(prev => ({ ...prev, accountName: e.target.value }))
                        }}
                        placeholder="Masukkan nama lengkap yang benar"
                        className="w-full rounded-xl bg-slate-800 border border-blue-500/50 px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                      />
                      <p className="text-white text-sm mt-2">
                        Nama ini akan memperbarui profil Anda dan digunakan sebagai nama pemegang rekening
                      </p>
                    </div>
                  )}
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
                    placeholder={isEditingProfileName ? newProfileName : userFullName}
                    className={`w-full rounded-xl bg-slate-800 border px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors ${errors.accountName ? 'border-red-500' : 'border-slate-600'}`}
                  />
                  <p className="text-slate-400 text-sm mt-2">
                    Harus sama persis dengan nama lengkap: <span className="text-white font-medium">{isEditingProfileName ? newProfileName : userFullName}</span>
                  </p>
                  {errors.accountName && (
                    <p className="text-red-400 text-sm mt-2 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      {errors.accountName}
                    </p>
                  )}
                </div>

                <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700">
                  <h4 className="text-white font-medium mb-3"> Ringkasan Data:</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Bank:</span>
                      <span className="text-white">{resolvedBankName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">No. Rekening:</span>
                      <span className="text-white">{formData.accountNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Nama Pemegang:</span>
                      <span className="text-white">{formData.accountName}</span>
                    </div>
                  </div>
                </div>

                {submitError && (
                  <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4">
                    <p className="text-red-400 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      {submitError}
                    </p>
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={prevStep}
                    disabled={isSubmitting}
                    className="flex-1 bg-slate-700 hover:bg-slate-600 text-white px-6 py-3 rounded-xl font-medium transition-colors"
                  >
                    Kembali
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 bg-gradient-to-r from-blue-500 to-blue-500 hover:from-blue-600 hover:to-blue-500 text-white px-6 py-3 rounded-xl font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Menyimpan...
                      </>
                    ) : (
                      'Simpan & Lanjutkan'
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {currentStep === 3 && (
            <div className="text-center py-8">
              <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle2 className="w-10 h-10 text-green-400" />
              </div>
              <h3 className="text-2xl font-bold text-white mb-4">
                 Setup Berhasil!
              </h3>
              <p className="text-slate-400 mb-6">
                Data rekening bank Anda telah tersimpan dengan aman.<br />
                Sekarang Anda dapat menggunakan semua fitur platform.
              </p>
              <div className="flex items-center justify-center gap-2 text-green-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Mengarahkan ke dashboard...</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
