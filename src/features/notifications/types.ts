export type NotificationType = 'success' | 'error' | 'warning' | 'info';

export type NotificationCategory =
  | 'order'
  | 'payment'
  | 'bot'
  | 'customer'
  | 'system'
  | 'withdrawal';

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  category: NotificationCategory;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationResponse {
  success: boolean;
  notifications: Notification[];
  total: number;
  timestamp: string;
  error?: string;
}

export interface GetNotificationsParams {
  since?: string;
  limit?: number;
}
