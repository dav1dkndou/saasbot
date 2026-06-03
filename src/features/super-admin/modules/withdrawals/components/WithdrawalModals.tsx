'use client'

import { AlertTriangle, CheckCircle2, Clock, X, XCircle } from 'lucide-react'
import type { Dispatch, ReactElement, SetStateAction } from 'react'
import type { WithdrawalRequest } from '@/features/super-admin/api/withdrawals'
import { formatCurrency } from '@/lib/formatters'

type WithdrawalStatus = WithdrawalRequest['status']
type ActionType = 'approve' | 'complete' | 'reject'
type ActionStatus = Exclude<WithdrawalStatus, 'pending'>

interface ActionModalState {
    show: boolean
    type: ActionType
    withdrawal: WithdrawalRequest | null
}

interface WithdrawalModalsProps {
    showDetailModal: boolean
    setShowDetailModal: (show: boolean) => void
    selectedWithdrawal: WithdrawalRequest | null
    actionModal: ActionModalState
    setActionModal: Dispatch<SetStateAction<ActionModalState>>
    rejectionReason: string
    setRejectionReason: (reason: string) => void
    notes: string
    setNotes: (notes: string) => void
    processing: string | null
    onStatusUpdate: (withdrawalId: string, status: ActionStatus, rejectionReason?: string) => void
}

const STATUS_ICON: Record<WithdrawalStatus, ReactElement> = {
    completed: <CheckCircle2 className="w-5 h-5 text-green-400" />,
    approved: <Clock className="w-5 h-5 text-blue-400" />,
    pending: <Clock className="w-5 h-5 text-orange-400" />,
    rejected: <XCircle className="w-5 h-5 text-red-400" />
}

const STATUS_COLOR: Record<WithdrawalStatus, string> = {
    completed: 'bg-green-100 text-green-800 border-green-200',
    approved: 'bg-blue-100 text-blue-800 border-blue-200',
    pending: 'bg-orange-100 text-orange-800 border-orange-200',
    rejected: 'bg-red-100 text-red-800 border-red-200'
}

const STATUS_TEXT: Record<WithdrawalStatus, string> = {
    completed: 'Selesai',
    approved: 'Disetujui',
    pending: 'Menunggu',
    rejected: 'Ditolak'
}

const ACTION_TO_STATUS: Record<ActionType, ActionStatus> = {
    approve: 'approved',
    complete: 'completed',
    reject: 'rejected'
}

const ACTION_TITLE: Record<ActionType, string> = {
    approve: 'Approve Withdrawal',
    complete: 'Complete Withdrawal',
    reject: 'Reject Withdrawal'
}

const ACTION_CONFIRMATION: Record<ActionType, string> = {
    approve: 'Withdrawal akan disetujui dan siap untuk ditransfer.',
    complete: 'Withdrawal akan ditandai sebagai selesai. Pastikan transfer sudah dilakukan.',
    reject: 'Withdrawal akan ditolak dan tidak dapat diproses lagi.'
}

const ACTION_BUTTON_CLASS: Record<ActionType, string> = {
    approve: 'bg-green-500 hover:bg-green-600 text-white',
    complete: 'bg-blue-500 hover:bg-blue-600 text-white',
    reject: 'bg-red-500 hover:bg-red-600 text-white'
}

const ACTION_BUTTON_LABEL: Record<ActionType, string> = {
    approve: 'Approve',
    complete: 'Complete',
    reject: 'Reject'
}

const EMPTY_ACTION_MODAL: ActionModalState = {
    show: false,
    type: 'approve',
    withdrawal: null
}

export function WithdrawalModals({
    showDetailModal,
    setShowDetailModal,
    selectedWithdrawal,
    actionModal,
    setActionModal,
    rejectionReason,
    setRejectionReason,
    notes,
    setNotes,
    processing,
    onStatusUpdate
}: WithdrawalModalsProps) {
    const closeActionModal = () => {
        setActionModal(EMPTY_ACTION_MODAL)
    }

    const handleActionSubmit = () => {
        if (!actionModal.withdrawal) {
            return
        }

        if (actionModal.type === 'reject' && !rejectionReason.trim()) {
            return
        }

        onStatusUpdate(
            actionModal.withdrawal.id,
            ACTION_TO_STATUS[actionModal.type],
            actionModal.type === 'reject' ? rejectionReason : undefined
        )
    }

    const isProcessing =
        actionModal.withdrawal !== null && processing === actionModal.withdrawal.id

    return (
        <>
            {showDetailModal && selectedWithdrawal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-slate-800 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between p-6 border-b border-slate-700">
                            <h2 className="text-xl font-bold text-white">Detail Withdrawal</h2>
                            <button
                                type="button"
                                onClick={() => setShowDetailModal(false)}
                                className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
                            >
                                <X className="w-5 h-5 text-white/70" />
                            </button>
                        </div>

                        <div className="p-6 space-y-6">
                            <div className="flex items-center gap-3">
                                {STATUS_ICON[selectedWithdrawal.status]}
                                <span
                                    className={`px-3 py-1 rounded-lg text-sm font-medium border ${STATUS_COLOR[selectedWithdrawal.status]}`}
                                >
                                    {STATUS_TEXT[selectedWithdrawal.status]}
                                </span>
                                {selectedWithdrawal.reference_number && (
                                    <span className="text-white/50 text-sm font-mono">
                                        {selectedWithdrawal.reference_number}
                                    </span>
                                )}
                            </div>

                            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
                                <h3 className="text-white font-semibold mb-3">Informasi User</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <span className="text-white/50 text-sm">Nama:</span>
                                        <div className="text-white">{selectedWithdrawal.profiles.full_name}</div>
                                    </div>
                                    <div>
                                        <span className="text-white/50 text-sm">Email:</span>
                                        <div className="text-white">{selectedWithdrawal.profiles.email}</div>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
                                <h3 className="text-white font-semibold mb-3">Detail Bank</h3>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div>
                                        <span className="text-white/50 text-sm">Bank:</span>
                                        <div className="text-white">{selectedWithdrawal.bank_name}</div>
                                    </div>
                                    <div>
                                        <span className="text-white/50 text-sm">Nomor Rekening:</span>
                                        <div className="text-white font-mono">{selectedWithdrawal.account_number}</div>
                                    </div>
                                    <div>
                                        <span className="text-white/50 text-sm">Nama Pemilik:</span>
                                        <div className="text-white">{selectedWithdrawal.account_name}</div>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
                                <h3 className="text-white font-semibold mb-3">Detail Amount</h3>
                                <div className="space-y-2">
                                    <div className="flex justify-between">
                                        <span className="text-white/70">Jumlah Withdraw:</span>
                                        <span className="text-white font-medium">{formatCurrency(selectedWithdrawal.amount)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-white/70">Biaya Admin:</span>
                                        <span className="text-red-400">- {formatCurrency(selectedWithdrawal.admin_fee)}</span>
                                    </div>
                                    <hr className="border-slate-600/50" />
                                    <div className="flex justify-between">
                                        <span className="text-white font-semibold">Yang Diterima:</span>
                                        <span className="text-green-400 font-bold">{formatCurrency(selectedWithdrawal.net_amount)}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
                                <h3 className="text-white font-semibold mb-3">Timeline</h3>
                                <div className="space-y-3">
                                    <div className="flex items-center gap-3">
                                        <div className="w-2 h-2 bg-orange-400 rounded-full"></div>
                                        <div>
                                            <div className="text-white/80">Withdrawal Requested</div>
                                            <div className="text-white/50 text-sm">
                                                {new Date(selectedWithdrawal.requested_at).toLocaleString('id-ID')}
                                            </div>
                                        </div>
                                    </div>

                                    {selectedWithdrawal.processed_at && (
                                        <div className="flex items-center gap-3">
                                            <div className="w-2 h-2 bg-blue-400 rounded-full"></div>
                                            <div>
                                                <div className="text-white/80">Processed by Admin</div>
                                                <div className="text-white/50 text-sm">
                                                    {new Date(selectedWithdrawal.processed_at).toLocaleString('id-ID')}
                                                </div>
                                                {selectedWithdrawal.processed_by_profile && (
                                                    <div className="text-white/60 text-sm">
                                                        by {selectedWithdrawal.processed_by_profile.full_name}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {selectedWithdrawal.completed_at && (
                                        <div className="flex items-center gap-3">
                                            <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                                            <div>
                                                <div className="text-white/80">Transfer Completed</div>
                                                <div className="text-white/50 text-sm">
                                                    {new Date(selectedWithdrawal.completed_at).toLocaleString('id-ID')}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {selectedWithdrawal.rejection_reason && (
                                <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4">
                                    <h3 className="text-red-400 font-semibold mb-2">Alasan Ditolak</h3>
                                    <p className="text-white/80">{selectedWithdrawal.rejection_reason}</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {actionModal.show && actionModal.withdrawal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-slate-800 border border-slate-700 rounded-2xl max-w-md w-full">
                        <div className="flex items-center justify-between p-6 border-b border-slate-700">
                            <h2 className="text-xl font-bold text-white">{ACTION_TITLE[actionModal.type]}</h2>
                            <button
                                type="button"
                                onClick={closeActionModal}
                                className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
                            >
                                <X className="w-5 h-5 text-white/70" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div className="flex items-start gap-3 p-4 bg-orange-500/10 border border-orange-500/30 rounded-xl">
                                <AlertTriangle className="w-5 h-5 text-orange-400 mt-0.5" />
                                <div>
                                    <div className="text-orange-400 font-medium">Konfirmasi Action</div>
                                    <div className="text-white/70 text-sm">{ACTION_CONFIRMATION[actionModal.type]}</div>
                                </div>
                            </div>

                            <div className="bg-slate-700/30 border border-slate-600/50 rounded-xl p-4">
                                <div className="text-white font-medium mb-2">{actionModal.withdrawal.profiles.full_name}</div>
                                <div className="text-white/60 text-sm mb-3">
                                    {actionModal.withdrawal.bank_name} - {actionModal.withdrawal.account_number}
                                </div>
                                <div className="text-2xl font-bold text-white">
                                    {formatCurrency(actionModal.withdrawal.net_amount)}
                                </div>
                            </div>

                            {actionModal.type === 'reject' && (
                                <div>
                                    <label className="block text-white font-medium mb-2">Alasan Penolakan *</label>
                                    <textarea
                                        value={rejectionReason}
                                        onChange={(event) => setRejectionReason(event.target.value)}
                                        placeholder="Masukkan alasan penolakan..."
                                        className="w-full h-24 px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-red-500/50 resize-none"
                                        required
                                    />
                                </div>
                            )}

                            <div>
                                <label className="block text-white font-medium mb-2">Catatan (Opsional)</label>
                                <textarea
                                    value={notes}
                                    onChange={(event) => setNotes(event.target.value)}
                                    placeholder="Tambahkan catatan internal..."
                                    className="w-full h-20 px-4 py-3 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50 resize-none"
                                />
                            </div>

                            <div className="flex gap-3 pt-4 border-t border-slate-700">
                                <button
                                    type="button"
                                    onClick={closeActionModal}
                                    className="flex-1 px-4 py-2 bg-slate-600/50 hover:bg-slate-600/70 text-white rounded-xl transition-all duration-200"
                                >
                                    Batal
                                </button>
                                <button
                                    type="button"
                                    onClick={handleActionSubmit}
                                    disabled={isProcessing || (actionModal.type === 'reject' && !rejectionReason.trim())}
                                    className={`flex-1 px-4 py-2 rounded-xl transition-all duration-200 font-medium disabled:opacity-50 disabled:cursor-not-allowed ${ACTION_BUTTON_CLASS[actionModal.type]}`}
                                >
                                    {isProcessing ? 'Processing...' : ACTION_BUTTON_LABEL[actionModal.type]}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
