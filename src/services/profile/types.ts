export type IsoDateTimeString = string
export type OptionalText = string | undefined

export interface Profile {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  username: string;
  phone?: OptionalText;
  avatar_url?: OptionalText;
  balance: number;
  total_spent: number;
  created_at: IsoDateTimeString;
  updated_at?: IsoDateTimeString;
}

export interface ProfileUpdateData {
  full_name?: OptionalText;
  username?: OptionalText;
  phone?: OptionalText;
  email?: OptionalText;
}

export interface ProfileUpdateWithPassword extends ProfileUpdateData {
  password?: string;
}

export interface ProfileStats {
  total_orders: number;
  total_spent: number;
  total_products: number;
  total_stores: number;
  member_since: IsoDateTimeString;
}

export interface ProfileAvatarUploadResult {
  avatar_url: string;
  public_url: string;
}

export interface ProfileNotificationSettings {
  email_notifications: boolean;
  telegram_notifications: boolean;
  order_updates: boolean;
  promotional: boolean;
}

export interface ProfileServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  emailChanged?: boolean;
}
