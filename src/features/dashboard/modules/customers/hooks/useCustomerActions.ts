import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  syncCustomers,
  fetchCustomerBalance,
  sendMessageToCustomer,
  updateCustomer,
  exportCustomers,
  type SendMessageParams,
  type UpdateCustomerParams,
  type ExportCustomersParams,
} from '../api'

type FetchCustomerBalanceParams = {
  telegramUserId: string
  botId: string
}

const getErrorMessage = (error: Error) => error.message || 'Terjadi kesalahan'

const showErrorToast = (title: string, error: Error) => {
  toast.error(title, {
    description: getErrorMessage(error),
  })
}

export function useSyncCustomers() {
  return useMutation({
    mutationFn: syncCustomers,
    onSuccess: (data) => {
      if (data.success) {
        toast.success('Customer sync completed!', {
          description: `${data.synced_customers} customers synced from bot interactions`,
          duration: 5000,
        })
      }
    },
    onError: (error: Error) => {
      showErrorToast('Failed to sync customers', error)
    },
  })
}

export function useFetchCustomerBalance() {
  return useMutation({
    mutationFn: ({ telegramUserId, botId }: FetchCustomerBalanceParams) =>
      fetchCustomerBalance(telegramUserId, botId),
  })
}

export function useSendMessage() {
  return useMutation({
    mutationFn: (params: SendMessageParams) => sendMessageToCustomer(params),
    onSuccess: () => {
      toast.success('Pesan berhasil dikirim!')
    },
    onError: (error: Error) => {
      showErrorToast('Gagal mengirim pesan', error)
    },
  })
}

export function useUpdateCustomer() {
  return useMutation({
    mutationFn: (params: UpdateCustomerParams) => updateCustomer(params),
    onSuccess: () => {
      toast.success('Customer berhasil diupdate!')
    },
    onError: (error: Error) => {
      showErrorToast('Gagal mengupdate customer', error)
    },
  })
}

export function useExportCustomers() {
  return useMutation({
    mutationFn: (params: ExportCustomersParams) => exportCustomers(params),
    onError: (error: Error) => {
      showErrorToast('Gagal export customers', error)
    },
  })
}
