export type BotId = string;
export type UserId = string;
export type StoreId = string;
export type BotStatus = 'active' | 'inactive' | 'suspended';
export type BotMutableStatus = Exclude<BotStatus, 'suspended'>;
export type IsoDateTimeString = string;

export interface StorePreview {
  id: StoreId;
  name: string;
  description?: string;
  logo_url?: string;
}

export interface TelegramBotInfo {
  id: number;
  is_bot: boolean;
  first_name: string;
  username: string;
}

export interface AdminBotFeatures {
  notifications: boolean;
  broadcast: boolean;
  stockManagement: boolean;
  orderManagement: boolean;
  customerManagement: boolean;
  transactionManagement: boolean;
  analytics: boolean;
}

export interface Bot {
  id: BotId;
  user_id: UserId;
  name: string;
  username: string;
  slug: string;
  telegram_token: string;
  status: BotStatus;
  created_at: IsoDateTimeString;
  updated_at?: IsoDateTimeString;
}

export interface BotWithStore extends Bot {
  store?: StorePreview;
}

export interface AdminBotConfig {
  adminTelegramId: string;
  botName: string;
  features: AdminBotFeatures;
}

export interface BotCreateData {
  name: string;
  username: string;
  telegram_token: string;
  user_id: UserId;
}

export interface BotUpdateData {
  name?: string;
  username?: string;
  status?: BotMutableStatus;
}

export interface BotServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface BotValidationResult {
  valid: boolean;
  bot_info?: TelegramBotInfo;
  error?: string;
}

export interface BotAccessValidation {
  bot: Bot;
  userId: UserId;
  storeIds: StoreId[];
}
