export type BotId = string;
export type BotToken = string;
export type TelegramId = string;
export type UserId = string;
export type BotUsername = string;
export type BotSettings = Record<string, unknown>;

export interface BaseBotOwnership {
  id: BotId;
  user_id: UserId;
}

export interface AdminBotConfig {
  adminTelegramId: TelegramId;
  botName: string;
  features: AdminBotFeatures;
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

export interface GenerateBotParams {
  botId: BotId;
  botToken: BotToken;
  config: AdminBotConfig;
  userId: UserId;
}

export interface BotData extends BaseBotOwnership {
  username: BotUsername;
  telegram_token: BotToken;
  settings?: BotSettings;
}
