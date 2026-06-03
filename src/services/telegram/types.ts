export type TelegramParseMode = 'HTML' | 'Markdown' | 'MarkdownV2'

export type TelegramChatId = number | string

export interface TelegramApiError {
  success: false
  error: string
}

export interface TelegramApiSuccess {
  success: true
  message_id?: number
}

export type TelegramOperationResult = TelegramApiSuccess | TelegramApiError

export interface TelegramMessage {
  chat_id: TelegramChatId
  text: string
  parse_mode?: TelegramParseMode
  reply_markup?: Record<string, unknown>
}

export interface TelegramDocument {
  chat_id: TelegramChatId
  document: Blob
  filename: string
  caption?: string
  parse_mode?: TelegramParseMode
}

export interface ProductDeliveryParams {
  telegram_user_id: number
  order_id: string
  product_name: string
  quantity: number
  total_amount: number
  account_details?: AccountDetail
  account_details_list?: AccountDetail[]
}

export interface AccountDetail {
  email: string
  password: string
  notes?: string | null
}

export interface TopupNotificationParams {
  telegram_user_id: number
  amount: number
  transaction_id: string
  new_balance: number
  bot_token: string
}

export interface WebhookUpdate {
  update_id: number
  message?: TelegramIncomingMessage
  callback_query?: TelegramCallbackQuery
}

export interface TelegramIncomingMessage {
  message_id: number
  from: TelegramFromUser
  chat: TelegramChat
  text?: string
  date: number
}

export interface TelegramCallbackQuery {
  id: string
  from: TelegramFromUser
  data?: string
}

export interface TelegramFromUser {
  id: number
  first_name: string
  last_name?: string
  username?: string
}

export interface TelegramChat {
  id: number
  type: string
}

export interface BotInfo {
  id: number
  is_bot: boolean
  first_name: string
  username: string
  can_join_groups: boolean
  can_read_all_group_messages: boolean
  supports_inline_queries: boolean
}

export interface SendMessageResult {
  success: boolean
  message_id?: number
  error?: string
}

export interface TelegramWebhookInfo {
  url: string
  pendingUpdates: number
}

export interface StoreBotJoin {
  bot_id: string
  bots?: Array<{ telegram_token?: string }>
}
