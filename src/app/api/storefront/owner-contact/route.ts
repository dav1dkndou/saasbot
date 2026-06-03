import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BotLookup = {
  id: string | number;
  name: string | null;
  username: string | null;
};

type ActivationLookup = {
  admin_telegram_id: number | null;
  admin_telegram_username: string | null;
  admin_name: string | null;
  status: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const BOT_CACHE_TTL_MS = 60_000;
const OWNER_CONTACT_CACHE_TTL_MS = 30_000;

const botCache = new Map<string, CacheEntry<BotLookup>>();
const ownerContactCache = new Map<string, CacheEntry<ActivationLookup | null>>();
const botInFlight = new Map<string, Promise<BotLookup | null>>();
const ownerContactInFlight = new Map<string, Promise<ActivationLookup | null>>();

function normalizeBotSlug(rawValue: string | null): string | null {
  if (!rawValue) {
    return null;
  }
  const normalized = rawValue.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function getFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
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
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function toCleanTelegramUsername(username: string): string {
  return username.replace(/^@+/, '').trim();
}

async function getBotBySlug(botSlug: string): Promise<BotLookup | null> {
  const cacheKey = `bot:${botSlug}`;
  const cached = getFromCache(botCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = botInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<BotLookup | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('bots').select('id, name, username').eq('slug', botSlug).single();
    if (error || !data) {
      return null;
    }

    const bot: BotLookup = {
      id: data.id,
      name: data.name,
      username: data.username
    };

    setCache(botCache, cacheKey, bot, BOT_CACHE_TTL_MS);
    return bot;
  })();

  botInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    botInFlight.delete(cacheKey);
  }
}

async function getOwnerContactByBotId(botId: string | number): Promise<ActivationLookup | null> {
  const cacheKey = `owner:${botId}`;
  const cached = getFromCacheNullable(ownerContactCache, cacheKey);
  if (cached.hit) {
    return cached.value;
  }

  const inFlight = ownerContactInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<ActivationLookup | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('admin_activation_codes')
      .select('admin_telegram_id, admin_telegram_username, admin_name, status')
      .eq('bot_id', botId)
      .eq('status', 'used')
      .order('used_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw error;
    }

    const activationData: ActivationLookup | null = data
      ? {
          admin_telegram_id: data.admin_telegram_id,
          admin_telegram_username: data.admin_telegram_username,
          admin_name: data.admin_name,
          status: data.status
        }
      : null;

    setCache(ownerContactCache, cacheKey, activationData, OWNER_CONTACT_CACHE_TTL_MS);
    return activationData;
  })();

  ownerContactInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    ownerContactInFlight.delete(cacheKey);
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const botSlug = normalizeBotSlug(searchParams.get('bot_slug'));

    if (!botSlug) {
      return NextResponse.json({ success: false, error: 'Bot slug is required' }, { status: 400 });
    }

    const bot = await getBotBySlug(botSlug);
    if (!bot) {
      logger.error(' [Owner Contact] Bot not found');
      return NextResponse.json({ success: false, error: 'Bot not found' }, { status: 404 });
    }

    let activationCode: ActivationLookup | null = null;
    try {
      activationCode = await getOwnerContactByBotId(bot.id);
    } catch (activationError) {
      logger.error(' [Owner Contact] Error fetching activation code:', activationError);
      return NextResponse.json({ success: false, error: 'Failed to fetch owner contact' }, { status: 500 });
    }

    if (!activationCode) {
      logger.dev(' [Owner Contact] No activation code found');
      return NextResponse.json(
        {
          success: true,
          hasContact: false,
          message: 'Kontak pemilik bot tidak tersedia'
        },
        { status: 200 }
      );
    }

    if (!activationCode.admin_telegram_username) {
      logger.dev(' [Owner Contact] No Telegram username available for admin');
      return NextResponse.json(
        {
          success: true,
          hasContact: false,
          ownerName: activationCode.admin_name,
          message: 'Username Telegram pemilik bot belum diatur. Silakan hubungi melalui bot.'
        },
        { status: 200 }
      );
    }

    const cleanUsername = toCleanTelegramUsername(activationCode.admin_telegram_username);
    const telegramLink = `https://t.me/${cleanUsername}`;

    logger.dev('[Owner Contact] Found owner contact:', {
      botSlug,
      adminName: activationCode.admin_name,
      adminTelegramId: activationCode.admin_telegram_id,
      adminUsername: cleanUsername
    });

    return NextResponse.json({
      success: true,
      hasContact: true,
      ownerName: activationCode.admin_name,
      telegramId: activationCode.admin_telegram_id,
      telegramUsername: cleanUsername,
      telegramLink,
      botName: bot.name,
      botUsername: bot.username
    });
  } catch (error) {
    logger.error(' [Owner Contact] Unexpected error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
