import type { Message, InlineKeyboardButton as TelegrafInlineKeyboardButton } from '@telegraf/types';
export type InlineKeyboardButton = TelegrafInlineKeyboardButton;
export type InlineKeyboardRow = InlineKeyboardButton[];
export type InlineKeyboard = InlineKeyboardRow[];
export interface DbProduct {
  id: string;
  store_id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  product_type: 'digital' | 'physical';
  category: string | null;
  image_url: string | null;
  status: 'active' | 'inactive';
  available_accounts?: number;
  created_at: string;
  updated_at: string;
  stores?: DbStore | { user_id: string };
}
export interface DbVariant {
  id: string;
  product_id: string;
  name: string;
  price: number;
  stock_quantity: number;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  min_order?: number;
  bulk_pricing?: BulkPricingTier[];
  available_account_count?: number;
  created_at: string;
  updated_at: string;
}
export interface BulkPricingTier {
  min_qty: number;
  price: number;
}
export interface DbStore {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  status: 'active' | 'inactive';
}
export interface DbBot {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  telegram_token: string;
  status: 'active' | 'inactive' | 'suspended';
  welcome_message: string | null;
  store_id?: string;
}
export interface DbCustomer {
  id: string;
  telegram_id: number;
  bot_id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  is_admin: boolean;
  balance: number;
  total_spent?: number;
  total_orders?: number;
  created_at: string;
}
export interface DbOrder {
  id: string;
  order_id: string;
  customer_id: string;
  telegram_user_id: number;
  customer_name: string;
  customer_telegram: string | null;
  user_name?: string;
  product_id: string | null;
  variant_id: string | null;
  bot_id: string;
  store_id: string;
  subtotal: number;
  admin_fee: number;
  payment_fee: number;
  discount: number;
  total_amount: number;
  quantity: number;
  status: string;
  payment_status: string | null;
  payment_method: string;
  payment_gateway: string | null;
  invoice_id: string | null;
  created_at: string;
  updated_at: string;
  notes: string | null;
  metadata: Record<string, unknown> | null;
  order_items?: DbOrderItem[];
  product_accounts?: DbProductAccount[];
}
export interface DbOrderItem {
  id?: string;
  product_name: string;
  product_type?: string;
  variant_name?: string;
  quantity: number;
  price: number;
  total: number;
  products?: {
    name?: string;
    product_type?: string;
    [key: string]: unknown;
  };
}
export interface DbProductAccount {
  id: string;
  email: string;
  password: string;
  notes: string | null;
  status: string;
}
export interface DbBalanceTransaction {
  id: string;
  customer_id: string;
  amount: number;
  type: 'credit' | 'debit' | 'refund' | 'purchase' | 'topup' | string;
  reference_type: string;
  reference_id: string | null;
  description: string | null;
  balance_before: number;
  balance_after: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
}
export interface PaymentProxyResult {
  success: boolean;
  data?: PaymentResponseData;
  error?: string;
  status?: number;
}
export interface PaymentResponseData {
  qr_url?: string;
  qr_string?: string;
  qr_image_url?: string;
  qr_link?: string;
  payment_link?: string;
  invoice?: string;
  trx_id?: string;
  ref_id?: string;
  order_id?: string;
  amount?: number;
  fee?: number;
  customer_fee?: number;
  status?: string;
  expired_at?: string;
  gateway?: 'sakurupiah' | 'sekalipay';
  transaction_type?: string;
  product_name?: string;
  quantity?: number;
  [key: string]: unknown;
}
export interface CronJobDetail {
  invoice?: string;
  order_id?: string;
  sekalipay_invoice?: string;
  status?: string;
  [key: string]: unknown;
}
export interface PendingOrderData {
  product: DbProduct;
  variant?: DbVariant;
  quantity: number;
  total: number;
  reservedAccountIds?: string[];
}
export interface ParsedAccount {
  email: string;
  password: string;
  additional_info?: string;
}
export interface PendingBulkUploadData {
  type: string;
  variant?: DbVariant;
  product?: DbProduct | { id: string; name: string };
  accounts?: ParsedAccount[] | string;
  fileName?: string;
  timestamp?: number;
  [key: string]: unknown;
}
export type VariantMap = Record<string, DbVariant>;
export interface VariantSelectionContext {
  nomor: string;
  variants: DbVariant[];
  total_pages: number;
  current_page: number;
  product?: DbProduct;
  [key: string]: unknown;
}
export type ProductMap = Record<string, DbProduct>;
export type CategoryProductsMap = Record<string, DbProduct[]>;
export type VariantsByProductMap = Record<string, DbVariant[]>;
export interface CacheEntry<T> {
  data: T[];
  timestamp: number;
}
export type TelegramMessage = Message.TextMessage;
export interface BroadcastRequestBody {
  message: string;
  bot_id?: string;
  bot_token?: string;
  broadcast_id?: string;
  admin_chat_id?: number;
  progress_message_id?: number;
  image_url?: string;
  send_separately?: boolean;
  target?: 'all' | 'admins';
  parse_mode?: 'HTML' | 'Markdown';
  telegram_username?: string;
  [key: string]: unknown;
}
export interface TelegramMessageOptions {
  parse_mode?: 'HTML' | 'Markdown' | 'MarkdownV2';
  reply_markup?: Record<string, unknown>;
  disable_web_page_preview?: boolean;
  [key: string]: unknown;
}
export interface PlanFeatures {
  max_bots?: number;
  max_products?: number;
  max_stores?: number;
  broadcast?: boolean;
  analytics?: boolean;
  [key: string]: unknown;
}
export interface VariantActionData {
  action: string;
  product: DbProduct;
  variant?: DbVariant;
  variants?: DbVariant[] | VariantMap;
  [key: string]: unknown;
}
export interface VariantEditData {
  product: DbProduct;
  step: string;
  variantData?: {
    name: string;
    description: string;
    price: number;
    stock_quantity: number;
  };
  [key: string]: unknown;
}
export interface BulkVariantUploadData {
  waiting: boolean;
  variants?: Array<{ name: string; price: number; stock_quantity: number; description?: string; product_id?: string }>;
  fileName?: string;
  [key: string]: unknown;
}
