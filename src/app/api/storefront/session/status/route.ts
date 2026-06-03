import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import {
    getCustomerSession,
    sessionIsIdle,
    sessionNeedsRefresh,
    isCustomerAuthenticated,
    getSessionStatus
} from '@/lib/storefront-auth';

type CacheEntry<T> = {
    value: T;
    expiresAt: number;
};

const BOT_CACHE_TTL_MS = 60_000;
const botIdBySlugCache = new Map<string, CacheEntry<string | null>>();
const botIdBySlugInFlight = new Map<string, Promise<string | null>>();

function normalizeSlug(value: string | null): string | null {
    if (!value) {
        return null;
    }
    const normalized = value.trim().toLowerCase();
    return normalized.length > 0 ? normalized : null;
}

function getFromCacheNullable<T>(cache: Map<string, CacheEntry<T | null>>, key: string): { hit: boolean; value: T | null } {
    const entry = cache.get(key);
    if (!entry) {
        return { hit: false, value: null };
    }
    if (Date.now() > entry.expiresAt) {
        cache.delete(key);
        return { hit: false, value: null };
    }
    return { hit: true, value: entry.value };
}

function setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
    cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function getBotIdBySlug(botSlug: string): Promise<string | null> {
    const cacheKey = `bot-id:${botSlug}`;
    const cached = getFromCacheNullable(botIdBySlugCache, cacheKey);
    if (cached.hit) {
        return cached.value;
    }

    const inFlight = botIdBySlugInFlight.get(cacheKey);
    if (inFlight) {
        return inFlight;
    }

    const loader = (async (): Promise<string | null> => {
        const supabase = createServiceRoleSupabase();
        const { data } = await supabase.from('bots').select('id').eq('slug', botSlug).single();
        if (!data?.id) {
            setCache(botIdBySlugCache, cacheKey, null, BOT_CACHE_TTL_MS);
            return null;
        }

        const botId = String(data.id);
        setCache(botIdBySlugCache, cacheKey, botId, BOT_CACHE_TTL_MS);
        return botId;
    })();

    botIdBySlugInFlight.set(cacheKey, loader);
    try {
        return await loader;
    } finally {
        botIdBySlugInFlight.delete(cacheKey);
    }
}

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const botSlug = normalizeSlug(searchParams.get('bot_slug'));

        if (!botSlug) {
            return NextResponse.json({ success: false, error: 'Missing bot_slug parameter' }, { status: 400 });
        }

        const session = await getCustomerSession();

        if (!session) {
            return NextResponse.json(
                {
                    success: false,
                    isValid: false,
                    error: 'No active session'
                },
                { status: 401 }
            );
        }

        const botId = await getBotIdBySlug(botSlug);

        if (!botId || session.botId !== botId) {
            return NextResponse.json(
                {
                    success: false,
                    isValid: false,
                    error: 'Session bot mismatch'
                },
                { status: 401 }
            );
    }

        const authenticated = await isCustomerAuthenticated();
        const sessionStatus = await getSessionStatus();
        const isIdle = sessionIsIdle(session);
        const needsRefresh = sessionNeedsRefresh(session);

        return NextResponse.json({
            success: true,
            isValid: true,
            isAuthenticated: authenticated,
            isIdle,
            needsRefresh,
            expiresIn: sessionStatus.expiresIn ?? Math.max(0, session.exp - Math.floor(Date.now() / 1000)),
            lastActivity: session.lastActivity,
            customerId: session.customerId,
            firstName: session.firstName
        });
    } catch (error) {
        logger.error('Session status error:', error);
        return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
    }
}
