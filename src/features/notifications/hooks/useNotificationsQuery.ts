'use client';

import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { getNotifications } from '../api/getNotifications';
import { notificationKeys } from '@/features/common';
import type { Notification, NotificationResponse } from '../types';

const STORAGE_KEY = 'read-notifications';
const NOTIFICATIONS_LIMIT = 30;
const REFETCH_INTERVAL_MS = 60 * 1000;

function getLocalStorageValue(key: string): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setLocalStorageValue(key: string, value: string): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    localStorage.setItem(key, value);
  } catch {
  }
}

function serializeReadNotificationIds(ids: Set<string>): string {
  return JSON.stringify(Array.from(ids));
}

function deserializeReadNotificationIds(rawValue: string | null): Set<string> {
  if (!rawValue) {
    return new Set();
  }

  try {
    const parsed = JSON.parse(rawValue) as unknown;
    if (!Array.isArray(parsed)) {
      return new Set();
    }

    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function withUpdatedReadIds(
  setReadIds: React.Dispatch<React.SetStateAction<Set<string>>>,
  updater: (current: Set<string>) => Set<string>
): void {
  setReadIds((previous) => {
    const next = updater(previous);
    setLocalStorageValue(STORAGE_KEY, serializeReadNotificationIds(next));
    return next;
  });
}

function getReadNotificationIds(): Set<string> {
  const rawValue = getLocalStorageValue(STORAGE_KEY);
  return deserializeReadNotificationIds(rawValue);
}

export function useNotificationsQuery(userId: string | undefined) {
  const [readIds, setReadIds] = useState<Set<string>>(() => getReadNotificationIds());

  const query = useQuery<NotificationResponse>({
    queryKey: notificationKeys.list(userId),
    queryFn: () => getNotifications({ limit: NOTIFICATIONS_LIMIT }),
    enabled: Boolean(userId),
    refetchInterval: REFETCH_INTERVAL_MS,
  });

  const notifications = useMemo<Notification[]>(() => {
    if (!query.data?.notifications) {
      return [];
    }

    return query.data.notifications.map((notification) => ({
      ...notification,
      read: readIds.has(notification.id),
    }));
  }, [query.data?.notifications, readIds]);

  const markAsRead = useCallback((id: string) => {
    withUpdatedReadIds(setReadIds, (current) => {
      const next = new Set(current);
      next.add(id);
      return next;
    });
  }, []);

  const markAllAsRead = useCallback(() => {
    withUpdatedReadIds(setReadIds, (current) => {
      const next = new Set(current);
      notifications.forEach((notification) => next.add(notification.id));
      return next;
    });
  }, [notifications]);

  const deleteNotification = useCallback((id: string) => {
    withUpdatedReadIds(setReadIds, (current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }, []);

  const unreadCount = useMemo(() => {
    return notifications.filter((notification) => !notification.read).length;
  }, [notifications]);

  return {
    notifications,
    unreadCount,
    loading: query.isLoading,
    error: query.error?.message || null,
    fetchNotifications: query.refetch,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  };
}
