'use client';

import { useState, useEffect } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import type { Database } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import { getSessionCached } from '@/lib/session-cache';
import { logger } from '@/lib/logger';

interface SimpleAuthState {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
}

type SessionLike = {
  access_token: string;
  user: User;
  expires_at?: number;
};

const AUTH_TIMEOUT_MS = 5000;
const LOADING_FALLBACK_MS = 3000;

function createUnauthenticatedState(): SimpleAuthState {
  return {
    isAuthenticated: false,
    isLoading: false,
    user: null
  };
}

function isValidSession(session: SessionLike | null | undefined): session is SessionLike {
  if (!session || !session.access_token || !session.user) {
    return false;
  }

  if (!session.expires_at) {
    return true;
  }

  return session.expires_at * 1000 > Date.now();
}

function toAuthState(session: SessionLike | null | undefined): SimpleAuthState {
  if (!isValidSession(session)) {
    return createUnauthenticatedState();
  }

  return {
    isAuthenticated: true,
    isLoading: false,
    user: session.user
  };
}

function createAuthTimeoutPromise(timeoutMs: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Auth check timeout')), timeoutMs);
  });
}

export function useSimpleAuth(): SimpleAuthState {
  const [authState, setAuthState] = useState<SimpleAuthState>({
    isAuthenticated: false,
    isLoading: true,
    user: null
  });

  useEffect(() => {
    let supabase: ReturnType<typeof createClientComponentClient<Database>> | null = null;
    let mounted = true;

    try {
      supabase = createClientComponentClient<Database>();
    } catch (error) {
      logger.error(' [SimpleAuth] Failed to create Supabase client:', error);
      setAuthState(createUnauthenticatedState());
      return;
    }

    const checkAuth = async () => {
      try {
        const authPromise = getSessionCached();
        const timeoutPromise = createAuthTimeoutPromise(AUTH_TIMEOUT_MS);
        const { session, error } = (await Promise.race([authPromise, timeoutPromise])) as {
          session: SessionLike | null;
          error?: Error;
        };

        if (!mounted) return;

        if (error) {
          setAuthState(createUnauthenticatedState());
          return;
        }

        setAuthState(toAuthState(session));
      } catch (_error) {
        if (!mounted) return;
        setAuthState(createUnauthenticatedState());
      }
    };

    void checkAuth();

    const fallbackTimeout = setTimeout(() => {
      if (mounted) {
        setAuthState((prev) => ({
          ...prev,
          isLoading: false
        }));
      }
    }, LOADING_FALLBACK_MS);

    let subscription: { unsubscribe: () => void } | null = null;
    if (supabase) {
      try {
        const { data } = supabase.auth.onAuthStateChange((_event: string, session: SessionLike | null) => {
          if (!mounted) return;

          setAuthState(toAuthState(session));
        });
        subscription = data.subscription;
      } catch (error) {
        logger.error(' [SimpleAuth] Failed to setup auth listener:', error);
      }
    }

    return () => {
      mounted = false;
      clearTimeout(fallbackTimeout);
      if (subscription) {
        try {
          subscription.unsubscribe();
        } catch (_error) { }
      }
    };
  }, []);

  return authState;
}

export function useAuthUI() {
  const { isAuthenticated, isLoading } = useSimpleAuth();

  return {
    isAuthenticated,
    isLoading,
    shouldShowAuthButtons: !isAuthenticated,
    shouldShowDashboard: isAuthenticated,
    getDashboardUrl: () => (isAuthenticated ? '/dashboard' : '/auth/login')
  };
}
