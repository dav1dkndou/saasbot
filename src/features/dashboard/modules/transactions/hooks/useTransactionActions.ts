import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  cancelTransaction,
  generateInvoice,
  getWithdrawalStats,
  refundTransaction,
  reviewTransaction,
  type GenerateInvoiceParams,
  type ReviewTransactionResponse,
} from '../api'

type TransactionActionMutation = (transactionId: string) => Promise<ReviewTransactionResponse>

const WITHDRAWAL_STATS_QUERY_KEY = ['withdrawalStats'] as const

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return 'Terjadi kesalahan, silakan coba lagi'
}

const showErrorToast = (title: string, error: unknown) => {
  toast.error(title, {
    description: getErrorMessage(error),
  })
}

const handleActionResult = (result: ReviewTransactionResponse, successMessage: string, errorTitle: string) => {
  if (result.success) {
    toast.success(successMessage)
    return
  }

  toast.error(errorTitle, {
    description: result.error || 'Aksi tidak dapat diproses',
  })
}

const useTransactionActionMutation = (
  mutationFn: TransactionActionMutation,
  successMessage: string,
  errorTitle: string,
) => {
  return useMutation({
    mutationFn,
    onSuccess: (result) => {
      handleActionResult(result, successMessage, errorTitle)
    },
    onError: (error) => {
      showErrorToast(errorTitle, error)
    },
  })
}

export function useGenerateInvoice() {
  return useMutation({
    mutationFn: (params: GenerateInvoiceParams) => generateInvoice(params),
    onSuccess: (result) => {
      if (result.success && result.url) {
        window.open(result.url, '_blank')
        toast.success('Invoice berhasil dibuat!')
        return
      }

      toast.error('Gagal membuat invoice', {
        description: result.error || 'URL invoice tidak tersedia',
      })
    },
    onError: (error) => {
      showErrorToast('Gagal membuat invoice', error)
    },
  })
}

export function useReviewTransaction() {
  return useTransactionActionMutation(reviewTransaction, 'Transaksi berhasil direview!', 'Gagal mereview transaksi')
}

export function useCancelTransaction() {
  return useTransactionActionMutation(cancelTransaction, 'Transaksi berhasil dibatalkan!', 'Gagal membatalkan transaksi')
}

export function useRefundTransaction() {
  return useTransactionActionMutation(refundTransaction, 'Refund berhasil diproses!', 'Gagal memproses refund')
}

export function useWithdrawalStats() {
  return useQuery({
    queryKey: WITHDRAWAL_STATS_QUERY_KEY,
    queryFn: getWithdrawalStats,
  })
}
