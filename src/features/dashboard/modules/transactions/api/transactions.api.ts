import { apiInstance } from '@/lib/axios'

interface TransactionItem {
  product_name: string
  quantity: number
  price: number
}

interface InvoiceTransaction {
  id: string
  order_id: string
  total_amount: number
  customer_name?: string
  created_at: string
  status: string
  items?: TransactionItem[]
}

export interface GenerateInvoiceParams {
  transaction: InvoiceTransaction
}

export interface GenerateInvoiceResponse {
  success: boolean
  url?: string
  error?: string
}

export interface ReviewTransactionResponse {
  success: boolean
  error?: string
}

interface WithdrawalStatsData {
  availableRevenue: number
  totalRevenue: number
  totalWithdrawn: number
  pendingWithdraw: number
}

export interface WithdrawalStatsResponse {
  success: boolean
  data?: WithdrawalStatsData
  error?: string
}

const TRANSACTION_BASE_PATH = '/api/transactions'

const buildTransactionActionPath = (transactionId: string, action: 'review' | 'cancel' | 'refund') =>
  `${TRANSACTION_BASE_PATH}/${transactionId}/${action}`

const postRequest = async <TResponse, TPayload = undefined>(url: string, payload?: TPayload): Promise<TResponse> => {
  const { data } = await apiInstance.post<TResponse>(url, payload)
  return data
}

const getRequest = async <TResponse>(url: string): Promise<TResponse> => {
  const { data } = await apiInstance.get<TResponse>(url)
  return data
}

export const generateInvoice = (params: GenerateInvoiceParams): Promise<GenerateInvoiceResponse> => {
  return postRequest<GenerateInvoiceResponse, GenerateInvoiceParams>('/api/invoices/generate', params)
}

export const reviewTransaction = (transactionId: string): Promise<ReviewTransactionResponse> => {
  return postRequest<ReviewTransactionResponse>(buildTransactionActionPath(transactionId, 'review'))
}

export const cancelTransaction = (transactionId: string): Promise<ReviewTransactionResponse> => {
  return postRequest<ReviewTransactionResponse>(buildTransactionActionPath(transactionId, 'cancel'))
}

export const refundTransaction = (transactionId: string): Promise<ReviewTransactionResponse> => {
  return postRequest<ReviewTransactionResponse>(buildTransactionActionPath(transactionId, 'refund'))
}

export const getWithdrawalStats = (): Promise<WithdrawalStatsResponse> => {
  return getRequest<WithdrawalStatsResponse>('/api/withdrawals?action=stats')
}
