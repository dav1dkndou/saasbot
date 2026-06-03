import { apiInstance } from '@/lib/axios';
import type { GetNotificationsParams, NotificationResponse } from '../types';

const NOTIFICATIONS_ENDPOINT = '/api/notifications';
const DEFAULT_NOTIFICATIONS_LIMIT = 30;

function buildNotificationQueryParams(params: GetNotificationsParams): GetNotificationsParams {
  return {
    since: params.since,
    limit: params.limit || DEFAULT_NOTIFICATIONS_LIMIT,
  };
}

function ensureNotificationsSuccess(data: NotificationResponse): NotificationResponse {
  if (!data.success && data.error) {
    throw new Error(data.error);
  }

  return data;
}

export async function getNotifications(
  params: GetNotificationsParams = {}
): Promise<NotificationResponse> {
  const queryParams = buildNotificationQueryParams(params);
  const { data } = await apiInstance.get<NotificationResponse>(NOTIFICATIONS_ENDPOINT, {
    params: queryParams,
  });

  return ensureNotificationsSuccess(data);
}
