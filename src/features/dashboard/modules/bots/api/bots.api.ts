import { apiInstance } from '@/lib/axios'

type BotAction = 'setup_webhook' | 'remove_webhook' | 'start_polling'
type StoreImageType = 'logo' | 'banner'

type PollingResponse = WebhookResponse & {
  already_running?: boolean
  is_starting?: boolean
}

const TELEGRAM_BOT_ENDPOINT = '/api/telegram/bot'
const TRIAL_EXPIRY_ENDPOINT = '/api/subscription/check-trial-expiry'
const STORE_IMAGE_ENDPOINT = '/api/stores/upload-image'

export interface SetupWebhookParams {
  token: string
}

export interface WebhookResponse {
  success: boolean
  webhookUrl?: string
  error?: string
}

export interface TrialCheckResponse {
  expired: boolean
  action?: string
  reason?: string
}

export interface UploadImageParams {
  file: File
  storeId: string
  imageType: StoreImageType
}

export interface UploadImageResponse {
  success: boolean
  url?: string
  error?: string
}

const postBotAction = async <TResponse>(params: SetupWebhookParams, action: BotAction): Promise<TResponse> => {
  const { data } = await apiInstance.post<TResponse>(TELEGRAM_BOT_ENDPOINT, {
    action,
    token: params.token,
  })

  return data
}

export async function setupBotWebhook(params: SetupWebhookParams): Promise<WebhookResponse> {
  return postBotAction<WebhookResponse>(params, 'setup_webhook')
}

export async function removeBotWebhook(params: SetupWebhookParams): Promise<WebhookResponse> {
  return postBotAction<WebhookResponse>(params, 'remove_webhook')
}

export async function startBotPolling(params: SetupWebhookParams): Promise<PollingResponse> {
  return postBotAction<PollingResponse>(params, 'start_polling')
}

export async function checkTrialExpiry(userId: string): Promise<TrialCheckResponse> {
  const { data } = await apiInstance.post<TrialCheckResponse>(TRIAL_EXPIRY_ENDPOINT, {
    userId,
  })

  return data
}

export async function uploadStoreImage(params: UploadImageParams): Promise<UploadImageResponse> {
  const formData = new FormData()
  formData.append('file', params.file)
  formData.append('storeId', params.storeId)
  formData.append('imageType', params.imageType)

  const { data } = await apiInstance.post<UploadImageResponse>(STORE_IMAGE_ENDPOINT, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })

  return data
}

export async function deleteStoreImage(storeId: string, imageType: StoreImageType): Promise<UploadImageResponse> {
  const queryParams = new URLSearchParams({
    storeId,
    imageType,
  })

  const { data } = await apiInstance.delete<UploadImageResponse>(
    `${STORE_IMAGE_ENDPOINT}?${queryParams.toString()}`,
  )

  return data
}
