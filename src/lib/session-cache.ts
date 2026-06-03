'use client';

import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import type { Session, AuthError } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import { withTimeout } from '@/lib/async-timeout';

const TTL_MS = 60000;
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;
const SESSION_FETCH_TIMEOUT_MS = 20000;

type SessionResult = { session: Session | null; error: AuthError | null };

let cachedSession: Session | null = null;
let fetchedAt = 0;
let pending: Promise<SessionResult> | null = null;
let subscribed = false;

function setCache(session: Session | null): void {
  cachedSession = session;
  fetchedAt = Date.now();
}

function clearCache(): void {
  cachedSession = null;
  fetchedAt = 0;
}

function isSessionExpired(session: Session | null, now: number): boolean {
  if (!session) {
    return true;
  }

  const expiresAt = session.expires_at;
  if (!expiresAt) {
    return false;
  }

  return expiresAt * 1000 <= now;
}

function hasFreshSession(now: number): boolean {
  if (!cachedSession) {
    return false;
  }

  if (now - fetchedAt > TTL_MS) {
    return false;
  }

  if (isSessionExpired(cachedSession, now)) {
    clearCache();
    return false;
  }

  return true;
}

function isRetryableError(error: AuthError): boolean {
  const message = error.message.toLowerCase();
  return message.includes('network') || message.includes('timeout') || message.includes('fetch');
}

function getFallbackCachedSession(): Session | null {
  if (!cachedSession) {
    return null;
  }

  const now = Date.now();
  if (isSessionExpired(cachedSession, now)) {
    clearCache();
    return null;
  }

  fetchedAt = now;
  return cachedSession;
}

function toAuthError(error: unknown): AuthError {
  if (error && typeof error === 'object' && 'message' in error) {
    const maybeAuthError = error as Partial<AuthError>;
    return {
      name: maybeAuthError.name ?? 'AuthError',
      message: String(maybeAuthError.message ?? 'Unknown auth error'),
      status: typeof maybeAuthError.status === 'number' ? maybeAuthError.status : 0
    } as AuthError;
  }

  return {
    name: 'UnknownAuthError',
    message: String(error),
    status: 0
  } as AuthError;
}

async function delayForRetry(attempt: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
}

async function fetchSessionWithRetry(): Promise<SessionResult> {
  const supabase = createClientComponentClient<Database>();
  let lastError: AuthError | null = null;

  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      const {
        data: { session },
        error
      } = await withTimeout(
        supabase.auth.getSession(),
        SESSION_FETCH_TIMEOUT_MS,
        'Session request timed out'
      );

      if (error) {
        lastError = error;

        if (attempt < MAX_RETRY_ATTEMPTS && isRetryableError(error)) {
          await delayForRetry(attempt);
          continue;
        }

        if (isRetryableError(error)) {
          const fallbackSession = getFallbackCachedSession();
          if (fallbackSession) {
            return { session: fallbackSession, error: null };
          }
        }

        setCache(null);
        return { session: null, error };
      }

      setCache(session);
      return { session, error: null };
    } catch (error) {
      lastError = toAuthError(error);

      if (attempt < MAX_RETRY_ATTEMPTS) {
        await delayForRetry(attempt);
        continue;
      }

      const fallbackSession = getFallbackCachedSession();
      if (fallbackSession) {
        return { session: fallbackSession, error: null };
      }
    }
  }

  const fallbackSession = getFallbackCachedSession();
  if (fallbackSession) {
    return { session: fallbackSession, error: null };
  }

  setCache(null);
  return { session: null, error: lastError };
}

function releasePendingAfterCompletion(): void {
  const current = pending;
  if (!current) {
    return;
  }

  current.finally(() => {
    queueMicrotask(() => {
      if (pending === current) {
        pending = null;
      }
    });
  });
}

function ensureSubscribed() {
  if (subscribed) {
    return;
  }

  const supabase = createClientComponentClient<Database>();
  const {
    data: { subscription }
  } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      setCache(null);
    } else {
      setCache(session);
    }
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => subscription?.unsubscribe(), { once: true });
  }

  subscribed = true;
}

export async function getSessionCached(): Promise<SessionResult> {
  ensureSubscribed();

  const now = Date.now();

  if (hasFreshSession(now)) {
    return { session: cachedSession, error: null };
  }

  if (pending) {
    return pending;
  }

  pending = fetchSessionWithRetry();
  releasePendingAfterCompletion();

  return pending;
}

export function clearSessionCache() {
  clearCache();
}
