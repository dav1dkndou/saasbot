import { apiInstance } from '@/lib/axios'
import type {
  CustomerBalanceResponse,
  SyncCustomersResponse,
  SendMessageResponse,
  CustomerUpdateResponse,
} from '@/types/api'

export type { CustomerBalanceResponse, SyncCustomersResponse, SendMessageResponse }

const CUSTOMERS_SYNC_ENDPOINT = '/api/customers/sync'
const CUSTOMERS_BALANCE_ENDPOINT = '/api/customers/balance'
const CUSTOMERS_SEND_MESSAGE_ENDPOINT = '/api/customers/send-message'
const CUSTOMERS_UPDATE_ENDPOINT = '/api/customers/update'
const CUSTOMERS_EXPORT_ENDPOINT = '/api/customers/export'

export interface SendMessageParams {
  customer_id: string
  message: string
  bot_token: string
}

export interface UpdateCustomerParams {
  customer_id: string
  updates: Record<string, unknown>
}

export type UpdateCustomerResponse = CustomerUpdateResponse

export interface ExportCustomersParams {
  customers: Record<string, unknown>[]
  totalCustomers: number
  activeCustomers: number
  vipCustomers: number
  totalRevenue: number
  totalBalance: number
}

export interface ExportCustomersResponse {
  success: boolean
  data?: Blob
  error?: string
}

export async function syncCustomers(): Promise<SyncCustomersResponse> {
  const { data } = await apiInstance.post<SyncCustomersResponse>(CUSTOMERS_SYNC_ENDPOINT)
  return data
}

export async function fetchCustomerBalance(telegramUserId: string, botId: string): Promise<CustomerBalanceResponse> {
  const queryParams = new URLSearchParams({
    telegram_user_id: telegramUserId,
    bot_id: botId,
  })

  const { data } = await apiInstance.get<CustomerBalanceResponse>(`${CUSTOMERS_BALANCE_ENDPOINT}?${queryParams.toString()}`)
  return data
}

export async function sendMessageToCustomer(params: SendMessageParams): Promise<SendMessageResponse> {
  const { data } = await apiInstance.post<SendMessageResponse>(CUSTOMERS_SEND_MESSAGE_ENDPOINT, params)
  return data
}

export async function updateCustomer(params: UpdateCustomerParams): Promise<UpdateCustomerResponse> {
  const { data } = await apiInstance.post<UpdateCustomerResponse>(CUSTOMERS_UPDATE_ENDPOINT, {
    customer_id: params.customer_id,
    ...params.updates,
  })

  return data
}

export async function exportCustomers(params: ExportCustomersParams): Promise<ExportCustomersResponse> {
  const response = await apiInstance.post<Blob>(CUSTOMERS_EXPORT_ENDPOINT, params, {
    responseType: 'blob',
  })

  return {
    success: true,
    data: response.data,
  }
}
