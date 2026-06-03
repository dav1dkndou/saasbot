import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getCustomerSession, refreshCustomerSession, sessionIsIdle, SESSION_CONFIG, updateSessionActivity } from '@/lib/storefront-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const BOT_CACHE_TTL_MS = 60_000;
const botIdBySlugCache = new Map<string, CacheEntry<string | null>>();
const botIdBySlugInFlight = new Map<string, Promise<string | null>>();

function normalizeSlug(value: unknown): string | null {
  if (typeof value !== 'string') {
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

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const botSlug = normalizeSlug(body.bot_slug);

    if (!botSlug) {
      return NextResponse.json({ success: false, error: 'Missing bot_slug' }, { status: 400 });
    }

    const session = await getCustomerSession();

    if (!session) {
      return NextResponse.json({ success: false, error: 'No active session' }, { status: 401 });
    }

    const botId = await getBotIdBySlug(botSlug);
    if (!botId) {
      return NextResponse.json({ success: false, error: 'Bot not found' }, { status: 404 });
    }

    if (session.botId !== botId) {
      return NextResponse.json({ success: false, error: 'Session bot mismatch' }, { status: 401 });
    }

    if (sessionIsIdle(session)) {
      return NextResponse.json({ success: false, error: 'Session idle timeout', isIdle: true }, { status: 401 });
    }

    const newToken = await refreshCustomerSession(session.customerId, session.botId);

    if (!newToken) {
      return NextResponse.json({ success: false, error: 'Failed to refresh session' }, { status: 500 });
    }

    logger.dev(`[Session] Refreshed for customer ${session.customerId}`);

    await updateSessionActivity();

    return NextResponse.json({
      success: true,
      message: 'Session refreshed',
      expiresIn: SESSION_CONFIG.DURATION
    });
  } catch (error) {
    logger.error('Session refresh error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
