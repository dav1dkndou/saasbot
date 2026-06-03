'use client'

import { useState, useEffect } from 'react'
import {
  Wallet,
  ArrowUpRight,
  TrendingUp,
  Clock,
  XCircle,
  CheckCircle2,
  RefreshCw,
  CreditCard,
  Plus,
  CheckCircle,
  AlertTriangle,
  Banknote,
  FileText,
  Info,
  User
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import { Modal } from './Modal'
import { toast } from 'sonner'
import {
  useWithdrawalStats,
  useWithdrawalHistory,
  useBankAccounts,
  useCreateWithdrawal,
  useAddBankAccount
} from '@/features/withdrawals/hooks/useWithdrawals'
import { useProfile } from '@/features/profile/hooks/useProfile'
import {
  BANK_OPTION_GROUPS,
  CUSTOM_BANK_VALUE,
  E_WALLET_PROVIDERS,
  WITHDRAWAL_BANK_ACCOUNT_INFO,
  WITHDRAWAL_LIMITS,
  WITHDRAWAL_STATUS_CONFIG,
} from '@/features/withdrawals/constants'

interface BalanceWithdrawProps {
  className?: string
}

const DEFAULT_STATUS_COLOR = 'bg-gray-100 text-gray-800 border-gray-200'
const DEFAULT_STATUS_LABEL = 'Unknown'

const STATUS_ICON_MAP = {
  completed: <CheckCircle2 className="w-4 h-4 text-green-400" />,
  approved: <Clock className="w-4 h-4 text-blue-400" />,
  pending: <Clock className="w-4 h-4 text-orange-400" />,
  rejected: <XCircle className="w-4 h-4 text-red-400" />
} as const

const DEFAULT_STATUS_ICON = <Clock className="w-4 h-4 text-gray-400" />

const formatNumberWithDots = (value: string) => {
  const numbers = value.replace(/\D/g, '')
  return numbers.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

const getNumericInput = (value: string) => {
  return value.replace(/\D/g, '')
}

const sanitizeAccountNumberInput = (value: string, isEWallet: boolean) => {
  return isEWallet ? value.replace(/[^0-9+]/g, '') : value.replace(/[^0-9]/g, '')
}

function getDefaultAccountName(userProfile?: { full_name?: string | null; username?: string | null; email?: string | null }) {
  return userProfile?.full_name || userProfile?.username || userProfile?.email?.split('@')[0] || ''
}

export function BalanceWithdraw({ className = '' }: BalanceWithdrawProps) {
  const { stats, loading: statsLoading, refetch: refetchStats } = useWithdrawalStats()
  const { history: withdrawHistory, loading: historyLoading, refetch: refetchHistory } = useWithdrawalHistory()
  const { accounts: bankAccounts, loading: bankLoading, refetch: refetchBankAccounts } = useBankAccounts()
  const { data: userProfile, isLoading: profileLoading } = useProfile()

  const createWithdrawalMutation = useCreateWithdrawal()
  const addBankAccountMutation = useAddBankAccount()

  const loading = statsLoading || historyLoading || bankLoading || profileLoading

  const [showWithdrawModal, setShowWithdrawModal] = useState(false)
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [selectedBankAccount, setSelectedBankAccount] = useState<string>('')
  const [showBankAccountModal, setShowBankAccountModal] = useState(false)

  const [newBankName, setNewBankName] = useState('')
  const [customBankName, setCustomBankName] = useState('')
  const [newAccountNumber, setNewAccountNumber] = useState('')
  const [newAccountName, setNewAccountName] = useState('')

  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawAmountDisplay, setWithdrawAmountDisplay] = useState('')

  const resetBankAccountForm = () => {
    setNewBankName('')
    setCustomBankName('')
    setNewAccountNumber('')
    setNewAccountName('')
  }

  const resetWithdrawForm = () => {
    setWithdrawAmount('')
    setWithdrawAmountDisplay('')
  }

  useEffect(() => {
    const primaryAccount = bankAccounts.find(acc => acc.is_primary)
    if (primaryAccount && !selectedBankAccount) {
      setSelectedBankAccount(primaryAccount.id)
    }
  }, [bankAccounts, selectedBankAccount])

  const selectedAccount = bankAccounts.find(acc => acc.id === selectedBankAccount)
  const isEWallet = E_WALLET_PROVIDERS.includes(newBankName as (typeof E_WALLET_PROVIDERS)[number])
  const hasReachedBankLimit = bankAccounts.length >= WITHDRAWAL_LIMITS.maxBankAccounts
  const withdrawFee = WITHDRAWAL_LIMITS.adminFee
  const withdrawAmountNum = parseFloat(withdrawAmount.replace(/\./g, '')) || 0
  const netWithdrawAmount = withdrawAmountNum - withdrawFee
  const maxAllowedAmount = Math.min(stats.availableRevenue, WITHDRAWAL_LIMITS.maxAmount)

  const handleAmountChange = (value: string) => {
    const numbers = getNumericInput(value)
    const numericValue = parseInt(numbers) || 0

    if (numericValue > maxAllowedAmount) {
      const maxAmount = maxAllowedAmount.toString()
      setWithdrawAmount(maxAmount)
      setWithdrawAmountDisplay(formatNumberWithDots(maxAmount))
    } else {
      setWithdrawAmount(numbers)
      setWithdrawAmountDisplay(formatNumberWithDots(numbers))
    }
  }

  const isAmountValid = withdrawAmountNum >= WITHDRAWAL_LIMITS.minAmount && withdrawAmountNum <= maxAllowedAmount
  const isAmountTooHigh = withdrawAmountNum > maxAllowedAmount
  const isAmountTooLow = withdrawAmountNum > 0 && withdrawAmountNum < WITHDRAWAL_LIMITS.minAmount

  useEffect(() => {
    if (showBankAccountModal && userProfile && !newAccountName) {
      setNewAccountName(getDefaultAccountName(userProfile))
    }
  }, [showBankAccountModal, userProfile, newAccountName])

  const handleAddBankAccount = async () => {
    const finalBankName = newBankName === CUSTOM_BANK_VALUE ? customBankName.trim() : newBankName.trim()

    if (!finalBankName || !newAccountNumber || !newAccountName) {
      toast.error('Mohon lengkapi semua data rekening!')
      return
    }

    if (newBankName === CUSTOM_BANK_VALUE && customBankName.trim().length < 2) {
      toast.error('Nama bank/e-wallet minimal 2 karakter!')
      return
    }

    try {
      await addBankAccountMutation.mutateAsync({
        bank_name: finalBankName,
        account_number: newAccountNumber.trim(),
        account_name: newAccountName.trim(),
      })

      setShowBankAccountModal(false)
      resetBankAccountForm()
      refetchBankAccounts()
    } catch {
      return
    }
  }

  const handleWithdraw = async () => {
    if (!withdrawAmount || !selectedBankAccount) {
      toast.error('Mohon lengkapi jumlah withdraw dan pilih rekening bank!')
      return
    }

    if (!isAmountValid) {
      if (isAmountTooLow) {
        toast.error(`Minimum withdraw ${formatCurrency(WITHDRAWAL_LIMITS.minAmount)}!`)
      } else if (isAmountTooHigh) {
        toast.error(`Jumlah melebihi saldo tersedia! Maksimum: ${formatCurrency(stats.availableRevenue)}`)
      }
      return
    }

    const selectedAccount = bankAccounts.find(acc => acc.id === selectedBankAccount)
    if (!selectedAccount) {
      toast.error('Rekening bank tidak ditemukan!')
      return
    }

    try {
      await createWithdrawalMutation.mutateAsync({
        amount: withdrawAmountNum,
        bankAccountId: selectedBankAccount,
      })

      setShowWithdrawModal(false)
      resetWithdrawForm()
      refetchStats()
      refetchHistory()
    } catch {
      return
    }
  }

  const getStatusIcon = (status: string) => {
    return STATUS_ICON_MAP[status as keyof typeof STATUS_ICON_MAP] || DEFAULT_STATUS_ICON
  }

  const getStatusColor = (status: string) => {
    return WITHDRAWAL_STATUS_CONFIG[status]?.color || DEFAULT_STATUS_COLOR
  }

  const getStatusText = (status: string) => {
    return WITHDRAWAL_STATUS_CONFIG[status]?.label || DEFAULT_STATUS_LABEL
  }

  if (loading) {
    return (
      <div className={`${className} flex items-center justify-center py-12`}>
        <div className="flex items-center gap-3 text-white/70">
          <RefreshCw className="w-5 h-5 animate-spin" />
          <span>Memuat data withdraw...</span>
        </div>
      </div>
    )
  }

  return (
    <div className={className}>
      <div className="bg-gradient-to-r from-slate-800/80 to-dark-700/80 border border-slate-600/50 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6 mb-4 sm:mb-6">
        <div className="flex items-center justify-between mb-3 sm:mb-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base lg:text-lg font-semibold text-white flex items-center gap-2 truncate">
              Bank & E-Wallet Tersimpan
            </h2>
            <p className="text-white/60 text-[10px] sm:text-xs lg:text-sm truncate">Data rekening untuk penarikan saldo</p>
          </div>
          {!hasReachedBankLimit && (
            <button
              type="button"
              onClick={() => setShowBankAccountModal(true)}
              className="px-2 sm:px-4 py-1.5 sm:py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg sm:rounded-xl text-[10px] sm:text-xs lg:text-sm font-medium transition-colors flex-shrink-0"
            >
              <span className="hidden sm:inline">Tambah Rekening</span>
              <span className="sm:hidden">+ Tambah</span>
            </button>
          )}
        </div>

        {bankAccounts.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:gap-4">
            {bankAccounts.map((account) => (
              <div key={account.id} className="bg-slate-700/50 border border-slate-600/30 rounded-lg sm:rounded-xl p-2 sm:p-3 lg:p-4">
                <div className="flex items-center justify-between mb-2 sm:mb-3">
                  <div className="flex items-center gap-1 sm:gap-2 min-w-0">
                    <span className="text-white font-semibold text-xs sm:text-sm lg:text-base truncate">{account.bank_name}</span>
                    {account.is_primary && (
                      <span className="px-1 sm:px-2 py-0.5 sm:py-1 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded text-[8px] sm:text-xs font-medium flex-shrink-0">
                        Primary
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1 sm:space-y-2 text-[10px] sm:text-xs lg:text-sm">
                  <div className="flex justify-between gap-1">
                    <span className="text-white/70">No. Rekening:</span>
                    <span className="text-white font-mono truncate">{account.account_number}</span>
                  </div>
                  <div className="flex justify-between gap-1">
                    <span className="text-white/70">Nama Pemilik:</span>
                    <span className="text-white truncate">{account.account_name}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <div className="text-white/50 mb-2"></div>
            <p className="text-white/70 mb-3">Belum ada rekening bank tersimpan</p>
            <button
              type="button"
              onClick={() => setShowBankAccountModal(true)}
              className="px-6 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-xl font-medium transition-colors"
            >
              Tambah Rekening Pertama
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-6 mb-4 sm:mb-6">
        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/60 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6">
          <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
            <div className="p-2 sm:p-3 bg-green-500/10 border border-green-500/20 rounded-lg sm:rounded-xl">
              <Wallet className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-green-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-white font-semibold text-xs sm:text-sm lg:text-base truncate">Total Revenue</h3>
              <p className="text-white/60 text-[10px] sm:text-xs lg:text-sm truncate">Total penjualan</p>
            </div>
          </div>
          <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1 truncate">
            {formatCurrency(stats.totalRevenue)}
          </div>
          <div className="flex items-center gap-1 sm:gap-2 text-green-400 text-[10px] sm:text-xs lg:text-sm truncate">
            <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 flex-shrink-0" />
            <span className="truncate">Dari {stats.totalWithdrawn > 0 ? 'penjualan' : 'semua penjualan'}</span>
          </div>
        </div>

        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/60 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6">
          <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
            <div className="p-2 sm:p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg sm:rounded-xl">
              <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-blue-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-white font-semibold text-xs sm:text-sm lg:text-base truncate">Bisa Ditarik</h3>
              <p className="text-white/60 text-[10px] sm:text-xs lg:text-sm truncate">Saldo tersedia</p>
            </div>
          </div>
          <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1 truncate">
            {formatCurrency(stats.availableRevenue)}
          </div>
          <button
            type="button"
            onClick={() => setShowWithdrawModal(true)}
            disabled={stats.availableRevenue < WITHDRAWAL_LIMITS.minAmount}
            className="w-full mt-2 sm:mt-3 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 hover:border-blue-500/30 text-blue-400 px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl transition-all duration-200 text-[10px] sm:text-xs lg:text-sm font-medium"
            title={stats.availableRevenue < WITHDRAWAL_LIMITS.minAmount ? `Saldo minimum ${formatCurrency(WITHDRAWAL_LIMITS.minAmount)} untuk withdraw` : 'Tarik Saldo'}
          >
            {stats.availableRevenue < WITHDRAWAL_LIMITS.minAmount ? 'Saldo Kurang' : 'Tarik Saldo'}
          </button>
        </div>

        <div className="bg-slate-800/60 backdrop-blur-sm border border-slate-700/60 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-6 col-span-2 lg:col-span-1">
          <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
            <div className="p-2 sm:p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg sm:rounded-xl">
              <Clock className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-white font-semibold text-xs sm:text-sm lg:text-base truncate">Sedang Diproses</h3>
              <p className="text-white/60 text-[10px] sm:text-xs lg:text-sm truncate">Withdraw pending</p>
            </div>
          </div>
          <div className="text-lg sm:text-xl lg:text-2xl font-bold text-white mb-1 truncate">
            {formatCurrency(stats.pendingWithdraw)}
          </div>
          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="w-full mt-2 sm:mt-3 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/30 text-amber-400 px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl transition-all duration-200 text-[10px] sm:text-xs lg:text-sm font-medium"
          >
            Lihat Riwayat
          </button>
        </div>
      </div>

      <Modal
        isOpen={showWithdrawModal}
        onClose={() => setShowWithdrawModal(false)}
        title="Tarik Saldo"
        size="lg"
      >
        <div className="space-y-6">
          <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-white/70">Saldo Tersedia:</span>
              <span className="text-white font-semibold">{formatCurrency(stats.availableRevenue)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-white/70">Biaya Admin:</span>
              <span className="text-red-400 font-semibold">{formatCurrency(withdrawFee)}</span>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-white font-medium mb-2">
              <Wallet className="w-4 h-4 text-blue-400" />
              Jumlah Withdraw
            </label>
            <input
              type="text"
              value={withdrawAmountDisplay}
              onChange={(e) => handleAmountChange(e.target.value)}
              className={`w-full bg-slate-700/50 border rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 transition-all duration-200 ${withdrawAmountNum === 0
                ? 'border-slate-600/50 focus:ring-blue-500/50 focus:border-blue-500'
                : isAmountValid
                  ? 'border-green-500/50 focus:ring-green-500/50 focus:border-green-500'
                  : 'border-red-500/50 focus:ring-red-500/50 focus:border-red-500'
                }`}
              placeholder="Masukkan jumlah withdraw..."
              inputMode="numeric"
            />
            <div className="flex justify-between items-center mt-1 text-sm">
              <span className="text-white/50">Minimum: {formatCurrency(WITHDRAWAL_LIMITS.minAmount)}</span>
              <span className="text-blue-400">Maksimum: {formatCurrency(maxAllowedAmount)}</span>
            </div>

            {isAmountTooLow && (
              <div className="mt-2 text-red-400 text-sm flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Minimum withdraw {formatCurrency(WITHDRAWAL_LIMITS.minAmount)}</span>
              </div>
            )}
            {isAmountTooHigh && (
              <div className="mt-2 text-red-400 text-sm flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Melebihi saldo tersedia ({formatCurrency(stats.availableRevenue)})</span>
              </div>
            )}
            {isAmountValid && withdrawAmountNum > 0 && (
              <div className="mt-2 text-green-400 text-sm flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                <span>Jumlah valid</span>
              </div>
            )}
          </div>

          <div>
            <label className="flex items-center gap-2 text-white font-medium mb-2">
              <CreditCard className="w-4 h-4 text-blue-400" />
              Pilih Rekening Bank
            </label>
            {bankAccounts.length > 0 ? (
              <select
                value={selectedBankAccount}
                onChange={(e) => setSelectedBankAccount(e.target.value)}
                className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
                title="Pilih rekening bank tujuan"
              >
                <option value="" className="bg-slate-800">Pilih Rekening...</option>
                {bankAccounts.map(account => (
                  <option key={account.id} value={account.id} className="bg-slate-800">
                    {account.bank_name} - {account.account_number}
                    {account.is_primary ? ' (Primary)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full bg-slate-700/30 border border-slate-600/50 rounded-xl px-4 py-3 text-center">
                <div className="text-white/60 mb-2 flex items-center justify-center gap-2">
                  <Banknote className="w-5 h-5" />
                  Belum ada rekening bank tersimpan
                </div>
                <button
                  type="button"
                  onClick={() => setShowBankAccountModal(true)}
                  className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm transition-colors flex items-center gap-2 mx-auto"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Rekening
                </button>
              </div>
            )}

            {selectedAccount && (
              <div className="mt-3 bg-slate-700/30 border border-slate-600/30 rounded-xl p-3">
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-white/70">Bank:</span>
                    <span className="text-white font-medium">{selectedAccount.bank_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/70">No. Rekening:</span>
                    <span className="text-white font-mono">{selectedAccount.account_number}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/70">Nama Pemilik:</span>
                    <span className="text-white">{selectedAccount.account_name}</span>
                  </div>
                  {selectedAccount.verified && (
                    <div className="flex justify-between items-center">
                      <span className="text-white/70">Status:</span>
                      <span className="text-green-400 text-xs flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Terverifikasi
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!hasReachedBankLimit && (
              <button
                type="button"
                onClick={() => setShowBankAccountModal(true)}
                className="w-full mt-3 px-4 py-2 border border-slate-600/50 hover:border-blue-500/50 text-white/70 hover:text-white rounded-xl text-sm transition-colors flex items-center gap-2 justify-center"
              >
                <Plus className="w-4 h-4" />
                Tambah Rekening Lain (Maks. {WITHDRAWAL_LIMITS.maxBankAccounts})
              </button>
            )}
          </div>

          {withdrawAmountNum > 0 && (
            <div className={`border rounded-xl p-4 ${isAmountValid
              ? 'bg-blue-500/10 border-blue-500/30'
              : 'bg-red-500/10 border-red-500/30'
              }`}>
              <div className="flex justify-between items-center mb-2">
                <span className="text-white/70">Jumlah Withdraw:</span>
                <span className="text-white">{formatCurrency(withdrawAmountNum)}</span>
              </div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-white/70">Biaya Admin:</span>
                <span className="text-red-400">- {formatCurrency(withdrawFee)}</span>
              </div>
              <hr className="border-slate-600/50 my-2" />
              <div className="flex justify-between items-center">
                <span className="text-white font-semibold">Diterima:</span>
                <span className={`font-bold ${isAmountValid ? 'text-green-400' : 'text-red-400'}`}>
                  {formatCurrency(netWithdrawAmount)}
                </span>
              </div>
              {!isAmountValid && withdrawAmountNum > 0 && (
                <div className="mt-2 text-red-400 text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Jumlah tidak valid
                </div>
              )}
            </div>
          )}

          <div className="flex gap-3 pt-4 border-t border-slate-600/50">
            <button
              type="button"
              onClick={() => setShowWithdrawModal(false)}
              className="flex-1 px-6 py-3 bg-slate-600/50 hover:bg-slate-600/70 text-white rounded-xl transition-all duration-200 font-medium flex items-center gap-2 justify-center"
            >
              <XCircle className="w-4 h-4" />
              Batal
            </button>
            <button
              type="button"
              onClick={handleWithdraw}
              disabled={!isAmountValid || !selectedBankAccount || createWithdrawalMutation.isPending}
              className="flex-1 px-6 py-3 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 disabled:from-gray-500 disabled:to-gray-600 disabled:cursor-not-allowed text-white rounded-xl transition-all duration-200 font-medium"
            >
              {createWithdrawalMutation.isPending ? (
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Memproses...</span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Banknote className="w-4 h-4" />
                  Ajukan Withdraw
                </div>
              )}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        title="Riwayat Withdraw"
        size="xl"
      >
        <div className="space-y-4">
          {withdrawHistory.length === 0 ? (
            <div className="text-center py-8">
              <div className="text-white/50 mb-2 flex justify-center">
                <FileText className="w-12 h-12" />
              </div>
              <p className="text-white/70">Belum ada riwayat withdraw</p>
              <p className="text-white/50 text-sm">Withdraw pertama Anda akan muncul di sini</p>
            </div>
          ) : (
            withdrawHistory.map((withdraw) => (
              <div key={withdraw.id} className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    {getStatusIcon(withdraw.status)}
                    <div>
                      <h4 className="text-white font-medium">{withdraw.reference_number || withdraw.id}</h4>
                      <p className="text-white/60 text-sm">{withdraw.bank_name} - {withdraw.account_number}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-white font-semibold">{formatCurrency(withdraw.amount)}</div>
                    <div className={`inline-block px-2 py-1 rounded-lg text-xs font-medium border ${getStatusColor(withdraw.status)}`}>
                      {getStatusText(withdraw.status)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <span className="text-white/50">Diminta:</span>
                    <div className="text-white/80">{new Date(withdraw.requested_at).toLocaleString('id-ID')}</div>
                  </div>
                  {withdraw.completed_at && (
                    <div>
                      <span className="text-white/50">Selesai:</span>
                      <div className="text-white/80">{new Date(withdraw.completed_at).toLocaleString('id-ID')}</div>
                    </div>
                  )}
                  <div>
                    <span className="text-white/50">Biaya:</span>
                    <div className="text-red-400">{formatCurrency(withdraw.admin_fee)}</div>
                  </div>
                  <div>
                    <span className="text-white/50">Diterima:</span>
                    <div className="text-green-400 font-medium">{formatCurrency(withdraw.net_amount)}</div>
                  </div>
                </div>

                {withdraw.reference_number && (
                  <div className="mt-3 pt-3 border-t border-slate-600/30">
                    <span className="text-white/50 text-sm">Reference: </span>
                    <span className="text-white/80 text-sm font-mono">{withdraw.reference_number}</span>
                  </div>
                )}

                {withdraw.rejection_reason && (
                  <div className="mt-3 pt-3 border-t border-slate-600/30">
                    <span className="text-red-400 text-sm">Alasan Ditolak: </span>
                    <span className="text-white/80 text-sm">{withdraw.rejection_reason}</span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Modal>

      <Modal
        isOpen={showBankAccountModal}
        onClose={() => {
          setShowBankAccountModal(false)
          resetBankAccountForm()
        }}
        title="Tambah Bank / E-Wallet"
        size="lg"
      >
        <div className="space-y-6">
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-blue-500/20 rounded-lg">
                <Info className="w-5 h-5 text-blue-400" />
              </div>
              <div className="flex-1">
                <h4 className="text-white font-medium mb-1">Informasi Penting</h4>
                <ul className="text-white/70 text-sm space-y-1">
                  {WITHDRAWAL_BANK_ACCOUNT_INFO.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-white font-medium mb-2">
              <Banknote className="w-4 h-4 text-blue-400" />
              Bank / E-Wallet
            </label>
            <select
              value={newBankName}
              onChange={(e) => setNewBankName(e.target.value)}
              className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
              title="Pilih bank atau e-wallet"
            >
              <option value="" className="bg-slate-800">Pilih Bank / E-Wallet...</option>
              {BANK_OPTION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label} className="bg-slate-800 text-white">
                  {group.options.map(([value, label]) => (
                    <option key={value} value={value} className="bg-slate-800">{label}</option>
                  ))}
                </optgroup>
              ))}
            </select>

            {newBankName === CUSTOM_BANK_VALUE && (
              <div className="mt-3">
                <input
                  type="text"
                  value={customBankName}
                  onChange={(e) => {
                    setCustomBankName(e.target.value)
                  }}
                  className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
                  placeholder="Masukkan nama bank / e-wallet lainnya..."
                  autoFocus
                />
                <p className="text-white/50 text-xs mt-1">
                  * Masukkan nama lengkap bank atau e-wallet (contoh: Bank Sinarmas, Flip, Bibit, dll)
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="flex items-center gap-2 text-white font-medium mb-2">
              <CreditCard className="w-4 h-4 text-blue-400" />
              Nomor Rekening / ID E-Wallet
            </label>
            <input
              type="text"
              value={newAccountNumber}
              onChange={(e) => {
                setNewAccountNumber(sanitizeAccountNumberInput(e.target.value, isEWallet))
              }}
              className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
              placeholder={isEWallet
                ? 'Masukkan nomor HP (contoh: 081234567890)'
                : 'Masukkan nomor rekening...'}
              maxLength={20}
            />
            {isEWallet && (
              <p className="text-blue-400 text-xs mt-1 flex items-center gap-1">
                <Info className="w-3 h-3" />
                Untuk e-wallet, masukkan nomor HP yang terdaftar
              </p>
            )}
          </div>

          <div>
            <label className="flex items-center gap-2 text-white font-medium mb-2">
              <User className="w-4 h-4 text-blue-400" />
              Nama Pemilik {isEWallet ? 'E-Wallet' : 'Rekening'}
            </label>
            <input
              type="text"
              value={newAccountName}
              readOnly
              className="w-full bg-slate-600/30 border border-slate-600/50 rounded-xl px-4 py-3 text-white/70 cursor-not-allowed"
              placeholder="Nama otomatis dari profil..."
            />
            <p className="text-white/50 text-xs mt-1">
              * Nama pemilik otomatis diambil dari profil Anda
            </p>
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => {
                setShowBankAccountModal(false)
                resetBankAccountForm()
              }}
              className="flex-1 px-4 py-3 border border-slate-600/50 hover:border-slate-500 text-white/70 hover:text-white rounded-xl transition-colors flex items-center gap-2 justify-center"
              disabled={addBankAccountMutation.isPending}
            >
              <XCircle className="w-4 h-4" />
              Batal
            </button>
            <button
              type="button"
              onClick={handleAddBankAccount}
              disabled={
                addBankAccountMutation.isPending ||
                !newBankName ||
                !newAccountNumber ||
                !newAccountName ||
                (newBankName === CUSTOM_BANK_VALUE && customBankName.trim().length < 2)
              }
              className="flex-1 px-4 py-3 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-500 disabled:cursor-not-allowed text-white rounded-xl transition-colors font-medium"
            >
              {addBankAccountMutation.isPending ? (
                <div className="flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Menyimpan...</span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" />
                  Simpan Rekening
                </div>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
