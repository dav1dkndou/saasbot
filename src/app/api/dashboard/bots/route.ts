import { NextRequest } from 'next/server';
import { createRouteHandlerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { successResponse, errorResponse } from '@/features/common';
import { getUserSubscription } from '@/lib/subscription';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface CreateBotPayload {
  name?: string;
  username?: string;
  telegram_token?: string;
  description?: string;
  slug?: string;
}

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type UsernameValidationResult =
  | { valid: true; value: string }
  | { valid: false; message: string };

type GenericValidationResult =
  | { valid: true }
  | { valid: false; message: string };

const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'store',
  'shop',
  'bot',
  'webhook',
  'dashboard',
  'auth',
  'login',
  'register',
  'checkout',
  'payment',
  'profile',
  'settings',
  'help',
  'support',
  'terms',
  'privacy',
  'about',
  'contact',
  'billing',
  'invoice'
]);

const SUBSCRIPTION_CACHE_TTL_MS = 20_000;
const subscriptionCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const getCached = <T>(cache: Map<string, CacheEntry<unknown>>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data as T;
};

const setCached = <T>(cache: Map<string, CacheEntry<unknown>>, key: string, data: T, ttlMs: number) => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
};

const withInFlight = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, pending as Promise<unknown>);
  return pending;
};

function sanitizeName(name: string) {
  return name.trim().slice(0, 100);
}

function sanitizeDescription(description: string) {
  return description.trim().slice(0, 500);
}

function validateUsername(username: string): UsernameValidationResult {
  const cleaned = username.replace(/^@/, '');
  if (cleaned.length < 3) return { valid: false, message: 'Username minimal 3 karakter' };
  if (cleaned.length > 32) return { valid: false, message: 'Username maksimal 32 karakter' };
  if (!/^[a-zA-Z0-9_]+$/.test(cleaned)) return { valid: false, message: 'Username hanya boleh huruf, angka, dan underscore' };
  return { valid: true, value: cleaned };
}

function validateBotToken(token: string): GenericValidationResult {
  if (!token || token.length < 20) return { valid: false, message: 'Token tidak valid' };
  const parts = token.split(':');
  if (parts.length !== 2) return { valid: false, message: 'Format token tidak valid. Format: {bot_id}:{secret}' };
  if (!/^\d+$/.test(parts[0])) return { valid: false, message: 'Bot ID harus berupa angka' };
  if (parts[1].length < 10) return { valid: false, message: 'Token secret terlalu pendek' };
  return { valid: true };
}

function validateSlug(slug: string): GenericValidationResult {
  if (!slug || slug.trim().length === 0) return { valid: false, message: 'Slug wajib diisi' };
  if (slug.trim().length < 3) return { valid: false, message: 'Minimal 3 karakter' };
  if (slug.length > 50) return { valid: false, message: 'Maksimal 50 karakter' };
  if (!/^[a-z0-9-]+$/.test(slug)) return { valid: false, message: 'Hanya huruf kecil (a-z), angka (0-9), dan dash (-)' };
  if (/^-|-$/.test(slug)) return { valid: false, message: 'Tidak boleh diawali atau diakhiri dengan dash (-)' };
  if (RESERVED_SLUGS.has(slug.toLowerCase())) return { valid: false, message: 'Slug ini sudah direserved oleh sistem' };
  return { valid: true };
}

const getSubscriptionCached = async (userId: string) => {
  const cacheKey = `subscription:${userId}`;
  const cached = getCached<Awaited<ReturnType<typeof getUserSubscription>>>(subscriptionCache, cacheKey);
  if (cached !== null) {
    return cached;
  }

  const subscription = await withInFlight(cacheKey, async () => {
    const fromCache = getCached<Awaited<ReturnType<typeof getUserSubscription>>>(subscriptionCache, cacheKey);
    if (fromCache !== null) {
      return fromCache;
    }

    const fetched = await getUserSubscription(userId);
    setCached(subscriptionCache, cacheKey, fetched, SUBSCRIPTION_CACHE_TTL_MS);
    return fetched;
  });

  return subscription;
};

export async function POST(request: NextRequest) {
  try {
    const authSupabase = await createRouteHandlerSupabase();
    const {
      data: { user },
      error: authError
    } = await authSupabase.auth.getUser();

    if (authError || !user) {
      return errorResponse('Unauthorized', 401);
    }

    const body = (await request.json()) as CreateBotPayload;
    const name = sanitizeName(body.name || '');
    const description = body.description ? sanitizeDescription(body.description) : null;
    const slug = String(body.slug || '').trim().toLowerCase();
    const token = String(body.telegram_token || '').trim();
    const usernameResult = validateUsername(String(body.username || ''));
    const tokenResult = validateBotToken(token);
    const slugResult = validateSlug(slug);

    if (!name) {
      return errorResponse('Nama bot tidak boleh kosong', 400);
    }

    if (!usernameResult.valid) {
      return errorResponse(usernameResult.message || 'Username tidak valid', 400);
    }

    if (!tokenResult.valid) {
      return errorResponse(tokenResult.message || 'Token tidak valid', 400);
    }

    if (!slugResult.valid) {
      return errorResponse(slugResult.message || 'Slug tidak valid', 400);
    }

    const serviceSupabase = createServiceRoleSupabase();
    const subscription = await getSubscriptionCached(user.id);
    if (!subscription) {
      return errorResponse('Subscription tidak aktif', 403);
    }

    const rawLimits = (subscription.subscription_plans?.limits || {}) as Record<string, unknown>;
    const botLimit = typeof rawLimits.bots === 'number' ? rawLimits.bots : 1;
    const { count: botCount, error: countError } = await serviceSupabase
      .from('bots')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);

    if (countError) {
      return errorResponse(countError.message || 'Gagal mengecek limit bot', 500);
    }

    if (botLimit !== -1 && (botCount || 0) >= botLimit) {
      return errorResponse(`Limit bot tercapai (${botCount || 0}/${botLimit})`, 409);
    }

    const { data: bot, error: botError } = await serviceSupabase
      .from('bots')
      .insert({
        user_id: user.id,
        name,
        slug,
        username: usernameResult.value,
        telegram_token: token,
        description,
        status: 'inactive'
      })
      .select('id, user_id, name, slug, username, telegram_token, description, status, webhook_url, settings, created_at, updated_at')
      .single();

    if (botError) {
      if (botError.code === '23505') {
        if ((botError.message || '').includes('slug')) {
          return errorResponse('Slug sudah digunakan. Pilih slug yang berbeda.', 409, 'DUPLICATE_SLUG');
        }
        if ((botError.message || '').includes('username')) {
          return errorResponse('Username bot sudah digunakan. Gunakan username yang berbeda.', 409, 'DUPLICATE_USERNAME');
        }
        if ((botError.message || '').includes('telegram_token')) {
          return errorResponse('Bot token ini sudah digunakan. Gunakan token yang berbeda.', 409, 'DUPLICATE_TOKEN');
        }
      }

      return errorResponse(botError.message || 'Gagal menambahkan bot', 500, botError.code);
    }

    const defaultStoreName = name || `@${usernameResult.value}`;
    const { data: store, error: storeError } = await serviceSupabase
      .from('stores')
      .insert({
        user_id: user.id,
        bot_id: bot.id,
        name: defaultStoreName,
        description,
        status: 'active',
        settings: {}
      })
      .select('id')
      .single();

    if (storeError) {
      return successResponse({
        bot,
        store: null,
        warning: 'Bot berhasil dibuat, tetapi store default gagal dibuat.'
      });
    }

    return successResponse({
      bot,
      store
    });
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : 'Internal server error', 500);
  }
}