export type BotId = string;
export type UserId = string;
export type TelegramToken = string;
export type StoreImageType = 'logo' | 'banner';
export type BotStatus = 'active' | 'inactive' | 'suspended' | 'error';
export type BotAction = 'setup_webhook' | 'remove_webhook' | 'start_polling';

export interface Bot {
  id: BotId;
  user_id: UserId;
  name: string;
  username: string;
  telegram_token: TelegramToken;
  description?: string | null;
  status: BotStatus;
  webhook_url?: string | null;
  settings?: Record<string, unknown>;
  usage_count?: number;
  last_activity_at?: string | null;
  created_at: string;
  updated_at: string;
  slug?: string;
}

export interface BotWithStats extends Bot {
  totalOrders?: number;
  logo_url?: string | null;
  banner_url?: string | null;
  show_banner?: boolean;
  totalRevenue?: number;
  activeUsers?: number;
  responseRate?: number;
  ordersProcessed?: number;
  productsDelivered?: number;
}

export interface NewBotForm {
  name: string;
  username: string;
  telegram_token: string;
  description: string;
  slug: string;
}

export interface EditBotForm {
  id: string;
  name: string;
  username: string;
  description: string;
  webhook_url: string;
  slug: string;
}

export interface SetupWebhookParams {
  action: 'setup_webhook';
  token: TelegramToken;
}

export interface RemoveWebhookParams {
  action: 'remove_webhook';
  token: TelegramToken;
}

export interface StartPollingParams {
  action: 'start_polling';
  token: TelegramToken;
}

export type TelegramBotAction = SetupWebhookParams | RemoveWebhookParams | StartPollingParams;

export interface TelegramBotResponse {
  success: boolean;
  error?: string;
  webhookUrl?: string;
  already_running?: boolean;
  is_starting?: boolean;
}

export interface UploadStoreImageParams {
  file: File;
  storeId: string;
  imageType: StoreImageType;
}

export interface UploadStoreImageResponse {
  success: boolean;
  url?: string;
  error?: string;
}

export interface CheckTrialExpiryParams {
  userId: UserId;
}

export interface CheckTrialExpiryResponse {
  expired: boolean;
  reason?: string;
  action?: 'upgrade_required' | string;
}

type BotsQueryScope = 'list' | 'detail' | 'stats';

const createBotsQueryKey = (scope: BotsQueryScope, value: string) => {
  return [...botsQueryKeys.all, scope, value] as const;
};

export const botsQueryKeys = {
  all: ['bots'] as const,
  list: (userId: UserId) => createBotsQueryKey('list', userId),
  detail: (botId: BotId) => createBotsQueryKey('detail', botId),
  stats: (botId: BotId) => createBotsQueryKey('stats', botId),
};
