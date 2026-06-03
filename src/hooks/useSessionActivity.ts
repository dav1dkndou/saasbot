'use client';

import { logger } from '@/lib/logger';
import { useEffect, useRef, useCallback, useState } from 'react';
import { apiInstance } from '@/lib/axios';

interface UseSessionActivityOptions {
    storeSlug: string;
    enabled?: boolean;
    onSessionExpired?: () => void;
    onSessionRefreshed?: () => void;
}

interface SessionStatus {
    isActive: boolean;
    lastActivity: Date;
    expiresIn: number;
    isRefreshing: boolean;
}

type LogoutReason = 'idle' | 'expired' | 'manual';

type SessionStatusResponse = {
    isIdle?: boolean;
    expiresIn?: number;
    needsRefresh?: boolean;
};

type RefreshSessionResponse = {
    success: boolean;
    expiresIn?: number;
};

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const;
const IDLE_TIMEOUT = 30 * 60 * 1000;
const SESSION_CHECK_INTERVAL = 5 * 60 * 1000;
const WARNING_THRESHOLD = 5 * 60;
const INITIAL_CHECK_DELAY = 10000;
const ACTIVITY_THROTTLE_MS = 30000;
const DEFAULT_EXPIRES_IN = 24 * 60 * 60;

function getStorefrontPath(storeSlug: string): string {
    return `/store/${storeSlug}`;
}

function extractHttpStatus(error: unknown): number | null {
    const status = (error as { response?: { status?: number } })?.response?.status;
    return typeof status === 'number' ? status : null;
}

function isUnauthorizedError(error: unknown): boolean {
    return extractHttpStatus(error) === 401;
}

function createInitialSessionStatus(): SessionStatus {
    return {
        isActive: true,
        lastActivity: new Date(),
        expiresIn: DEFAULT_EXPIRES_IN,
        isRefreshing: false
    };
}

export function useSessionActivity({ storeSlug, enabled = true, onSessionExpired, onSessionRefreshed }: UseSessionActivityOptions) {
    const lastActivityRef = useRef<number>(Date.now());
    const lastApiCheckRef = useRef<number>(0);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const isInitializedRef = useRef<boolean>(false);
    const isRefreshingRef = useRef<boolean>(false);

    const [sessionStatus, setSessionStatus] = useState<SessionStatus>(createInitialSessionStatus);
    const [showExpiryWarning, setShowExpiryWarning] = useState(false);

    const updateActivity = useCallback(() => {
        const timestamp = Date.now();
        lastActivityRef.current = timestamp;
        setSessionStatus((prev) => ({
            ...prev,
            lastActivity: new Date(timestamp),
            isActive: true
        }));
    }, []);

    const handleLogout = useCallback(
        async (reason: LogoutReason) => {
            const redirectPath = getStorefrontPath(storeSlug);

            try {
                logger.dev(`[Session] Logging out: ${reason}`);

                await apiInstance.post('/api/storefront/logout');

                sessionStorage.removeItem(`storefront_login_status_${storeSlug}`);
                sessionStorage.removeItem(`cart_${storeSlug}`);

                onSessionExpired?.();
                window.location.href = redirectPath;
            } catch (error) {
                logger.error('[Session] Logout error:', error);
                window.location.href = redirectPath;
            }
        },
        [storeSlug, onSessionExpired]
    );

    const refreshSession = useCallback(async () => {
        if (isRefreshingRef.current) {
            return false;
        }

        try {
            isRefreshingRef.current = true;
            setSessionStatus((prev) => ({ ...prev, isRefreshing: true }));

            const { data: result } = await apiInstance.post<RefreshSessionResponse>('/api/storefront/session/refresh', {
                bot_slug: storeSlug
            });

            if (result.success) {
                setSessionStatus((prev) => ({
                    ...prev,
                    expiresIn: result.expiresIn || DEFAULT_EXPIRES_IN,
                    isRefreshing: false
                }));
                setShowExpiryWarning(false);
                onSessionRefreshed?.();
                logger.dev('[Session] Refreshed successfully');
                return true;
            }

            return false;
        } catch (error) {
            if (isUnauthorizedError(error)) {
                await handleLogout('expired');
            }
            logger.error('[Session] Refresh error:', error);
            return false;
        } finally {
            isRefreshingRef.current = false;
            setSessionStatus((prev) => ({ ...prev, isRefreshing: false }));
        }
    }, [storeSlug, handleLogout, onSessionRefreshed]);

    const checkIdleTimeout = useCallback(() => {
        const now = Date.now();
        const idleTime = now - lastActivityRef.current;

        if (idleTime >= IDLE_TIMEOUT) {
            logger.dev(`[Session] Idle timeout: ${Math.round(idleTime / 1000 / 60)} minutes`);
            void handleLogout('idle');
            return true;
        }

        return false;
    }, [handleLogout]);

    const checkSessionStatus = useCallback(async () => {
        const now = Date.now();
        if (now - lastApiCheckRef.current < SESSION_CHECK_INTERVAL) {
            return;
        }

        lastApiCheckRef.current = now;

        try {
            const { data: result } = await apiInstance.get<SessionStatusResponse>(
                `/api/storefront/session/status?bot_slug=${storeSlug}`
            );

            if (result.isIdle) {
                await handleLogout('idle');
                return;
            }

            setSessionStatus((prev) => ({
                ...prev,
                expiresIn: result.expiresIn || prev.expiresIn
            }));

            if (result.expiresIn && result.expiresIn <= WARNING_THRESHOLD) {
                setShowExpiryWarning(true);
            }

            if (result.needsRefresh) {
                await refreshSession();
            }
        } catch (error) {
            if (isUnauthorizedError(error)) {
                await handleLogout('expired');
                return;
            }
            logger.error('[Session] Status check error:', error);
        }
    }, [storeSlug, handleLogout, refreshSession]);

    useEffect(() => {
        if (!enabled) return;

        let lastUpdate = 0;

        const handleActivity = () => {
            const now = Date.now();
            if (now - lastUpdate > ACTIVITY_THROTTLE_MS) {
                lastUpdate = now;
                updateActivity();
            }
        };

        ACTIVITY_EVENTS.forEach((event) => {
            window.addEventListener(event, handleActivity, { passive: true });
        });

        return () => {
            ACTIVITY_EVENTS.forEach((event) => {
                window.removeEventListener(event, handleActivity);
            });
        };
    }, [enabled, updateActivity]);

    useEffect(() => {
        if (!enabled || isInitializedRef.current) return;
        isInitializedRef.current = true;

        const initialTimeout = setTimeout(() => {
            void (async () => {
                if (!checkIdleTimeout()) {
                    await checkSessionStatus();
                }
            })();
        }, INITIAL_CHECK_DELAY);

        intervalRef.current = setInterval(() => {
            if (!checkIdleTimeout()) {
                void checkSessionStatus();
            }
        }, SESSION_CHECK_INTERVAL);

        return () => {
            clearTimeout(initialTimeout);
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
            }
            isInitializedRef.current = false;
        };
    }, [enabled, checkIdleTimeout, checkSessionStatus]);

    const dismissWarningAndExtend = useCallback(async () => {
        setShowExpiryWarning(false);
        await refreshSession();
    }, [refreshSession]);

    return {
        sessionStatus,
        showExpiryWarning,
        refreshSession,
        dismissWarningAndExtend,
        logout: () => handleLogout('manual')
    };
}

export default useSessionActivity;
