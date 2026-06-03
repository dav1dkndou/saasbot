import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  setupBotWebhook,
  removeBotWebhook,
  startBotPolling,
  checkTrialExpiry,
  uploadStoreImage,
  deleteStoreImage,
  type SetupWebhookParams,
  type UploadImageParams,
} from '../api'

type StoreImageType = 'logo' | 'banner'

type DeleteStoreImageParams = {
  storeId: string
  imageType: StoreImageType
}

const getErrorMessage = (error: Error) => error.message || 'Terjadi kesalahan'

const getImageTypeLabel = (imageType: StoreImageType) => (imageType === 'logo' ? 'Logo' : 'Banner')

export function useSetupWebhook() {
  return useMutation({
    mutationFn: (params: SetupWebhookParams) => setupBotWebhook(params),
    onSuccess: (data) => {
      if (data.success) {
        toast.success('Webhook berhasil disetup')
      }
    },
    onError: (error: Error) => {
      toast.error('Gagal setup webhook', {
        description: getErrorMessage(error),
      })
    },
  })
}

export function useRemoveWebhook() {
  return useMutation({
    mutationFn: (params: SetupWebhookParams) => removeBotWebhook(params),
    onSuccess: () => {
      toast.info('Webhook dihapus')
    },
    onError: (error: Error) => {
      toast.error('Gagal menghapus webhook', {
        description: getErrorMessage(error),
      })
    },
  })
}

export function useStartPolling() {
  return useMutation({
    mutationFn: (params: SetupWebhookParams) => startBotPolling(params),
    onError: (error: Error) => {
      toast.error('Gagal memulai polling mode', {
        description: getErrorMessage(error),
      })
    },
  })
}

export function useCheckTrialExpiry() {
  return useMutation({
    mutationFn: (userId: string) => checkTrialExpiry(userId),
  })
}

export function useUploadStoreImage() {
  return useMutation({
    mutationFn: (params: UploadImageParams) => uploadStoreImage(params),
    onSuccess: (_, variables) => {
      toast.success(`${getImageTypeLabel(variables.imageType)} berhasil diupload!`)
    },
    onError: (error: Error) => {
      toast.error('Gagal upload gambar', {
        description: getErrorMessage(error),
      })
    },
  })
}

export function useDeleteStoreImage() {
  return useMutation({
    mutationFn: ({ storeId, imageType }: DeleteStoreImageParams) =>
      deleteStoreImage(storeId, imageType),
    onSuccess: (_, variables) => {
      toast.success(`${getImageTypeLabel(variables.imageType)} berhasil dihapus!`)
    },
    onError: (error: Error) => {
      toast.error('Gagal hapus gambar', {
        description: getErrorMessage(error),
      })
    },
  })
}
