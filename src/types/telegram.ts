// Telegram Bot Types untuk TypeScript

export type TelegramChatType = 'private' | 'group' | 'supergroup' | 'channel'
export type BotStatus = 'active' | 'inactive' | 'suspended'
export type ProductStatus = 'active' | 'inactive'
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'
export type CustomerStatus = 'active' | 'blocked'
export type BotEventType = 'message' | 'command' | 'callback' | 'error'
export type TemplateCategory = 'welcome' | 'product' | 'order' | 'support' | 'custom'

export interface TelegramUser {
  id: number
  is_bot: boolean
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
}

export interface TelegramChat {
  id: number
  type: TelegramChatType
  title?: string
  username?: string
  first_name?: string
  last_name?: string
}

export interface TelegramMessage {
  message_id: number
  from?: TelegramUser
  date: number
  chat: TelegramChat
  text?: string
  photo?: TelegramPhotoSize[]
  document?: TelegramDocument
  reply_to_message?: TelegramMessage
}

export interface TelegramPhotoSize {
  file_id: string
  file_unique_id: string
  width: number
  height: number
  file_size?: number
}

export interface TelegramDocument {
  file_id: string
  file_unique_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface TelegramUpdate {
  update_id: number
  message?: TelegramMessage
  edited_message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
  inline_query?: TelegramInlineQuery
}

export interface TelegramCallbackQuery {
  id: string
  from: TelegramUser
  message?: TelegramMessage
  data?: string
}

export interface TelegramInlineQuery {
  id: string
  from: TelegramUser
  query: string
  offset: string
}

// Bot Configuration Types
export interface BotSettings {
  id: string
  name: string
  token: string
  username: string
  description?: string
  welcome_message?: string
  commands: BotCommand[]
  auto_reply: boolean
  webhook_url?: string
  created_at: Date
  updated_at: Date
  status: BotStatus
}

export interface BotCommand {
  command: string
  description: string
  response: string
  enabled: boolean
}

// Analytics Types
export interface BotAnalytics {
  bot_id: string
  total_users: number
  active_users_today: number
  active_users_week: number
  total_messages: number
  messages_today: number
  popular_commands: CommandStats[]
  user_growth: UserGrowthData[]
}

export interface CommandStats {
  command: string
  usage_count: number
  last_used: Date
}

export interface UserGrowthData {
  date: string
  new_users: number
  total_users: number
}

// E-commerce Integration Types
export interface Product {
  id: string
  name: string
  description: string
  price: number
  currency: string
  image_url?: string
  category: string
  stock: number
  status: ProductStatus
  telegram_message_template?: string
}

export interface Order {
  id: string
  user_id: number
  user_name: string
  products: OrderItem[]
  total_amount: number
  currency: string
  status: OrderStatus
  payment_method?: string
  shipping_address?: string
  created_at: Date
  updated_at: Date
}

export interface OrderItem {
  product_id: string
  product_name: string
  quantity: number
  price: number
}

// Customer Management Types
export interface Customer {
  telegram_id: number
  username?: string
  first_name: string
  last_name?: string
  phone?: string
  email?: string
  total_orders: number
  total_spent: number
  last_interaction: Date
  status: CustomerStatus
  notes?: string
}

// Webhook Types
export interface WebhookConfig {
  url: string
  secret_token?: string
  max_connections?: number
  allowed_updates?: string[]
}

// API Response Types
export interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
  message?: string
}

export interface BotApiResponse extends ApiResponse {
  bot_info?: {
    id: number
    username: string
    first_name: string
    can_join_groups: boolean
    can_read_all_group_messages: boolean
    supports_inline_queries: boolean
  }
}

// Event Types untuk Real-time Updates
export interface BotEvent {
  type: BotEventType
  bot_id: string
  user_id: number
  ctx: object
  timestamp: Date
}

// Template Types untuk Auto-responses
export interface MessageTemplate {
  id: string
  name: string
  content: string
  variables: string[]
  category: TemplateCategory
  enabled: boolean
}

// Integration Types
export interface PaymentProvider {
  name: string
  api_key: string
  webhook_url: string
  supported_currencies: string[]
  enabled: boolean
}

export interface ShippingProvider {
  name: string
  api_key: string
  tracking_url_template: string
  enabled: boolean
}
