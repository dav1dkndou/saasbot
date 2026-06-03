import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils';
import type { WebhookSyncResult } from '@/features/admin-sync-webhooks/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BotRow = {
  id: string;
  name: string;
  username: string | null;
  telegram_token: string;
  webhook_url: string | null;
  status: string;
};

type WebhookInfo = { url: string; pendingUpdates: number } | null;
type SupabaseServerClient = Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'];

const CACHE_TTL = {
  activeBotsMs: 20_000,
  webhookInfoMs: 20_000,
  getStatusMs: 10_000
};

let activeBotsCache: { data: BotRow[]; expiresAt: number } | null = null;
let activeBotsInFlight: Promise<BotRow[]> | null = null;

const webhookInfoCache = new Map<string, { data: WebhookInfo; expiresAt: number }>();
const webhookInfoInFlight = new Map<string, Promise<WebhookInfo>>();

let getStatusCache:
  | {
      data: {
        success: boolean;
        stats: { total: number; synced: number; needsSync: number; noWebhook: number };
        bots: Array<{
          id: string;
          name: string;
          username: string | null;
          dbWebhookUrl: string | null;
          telegramWebhookUrl: string | null;
          isSynced: boolean | null;
          needsSync: boolean | null;
          pendingUpdates: number;
        }>;
      };
      expiresAt: number;
    }
  | null = null;

function nowMs() {
  return Date.now();
}

function invalidateCaches() {
  activeBotsCache = null;
  getStatusCache = null;
  webhookInfoCache.clear();
  webhookInfoInFlight.clear();
}

async function fetchWebhookInfo(token: string): Promise<WebhookInfo> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
    const data = await response.json();

    if (data.ok) {
      return {
        url: data.result.url || '',
        pendingUpdates: data.result.pending_update_count || 0
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function getWebhookInfo(token: string): Promise<WebhookInfo> {
  const cached = webhookInfoCache.get(token);
  const ts = nowMs();
  if (cached && cached.expiresAt > ts) {
    return cached.data;
  }

  const existing = webhookInfoInFlight.get(token);
  if (existing) {
    return existing;
  }

  const request = fetchWebhookInfo(token)
    .then((result) => {
      webhookInfoCache.set(token, { data: result, expiresAt: nowMs() + CACHE_TTL.webhookInfoMs });
      return result;
    })
    .finally(() => {
      webhookInfoInFlight.delete(token);
    });

  webhookInfoInFlight.set(token, request);
  return request;
}

async function getActiveBots(supabase: SupabaseServerClient): Promise<BotRow[]> {
  const ts = nowMs();
  if (activeBotsCache && activeBotsCache.expiresAt > ts) {
    return activeBotsCache.data;
  }

  if (activeBotsInFlight) {
    return activeBotsInFlight;
  }

  activeBotsInFlight = (async () => {
    const { data, error } = await supabase
      .from('bots')
      .select('id, name, username, telegram_token, webhook_url, status')
      .eq('status', 'active');

    if (error) {
      throw new Error('Failed to fetch bots');
    }

    const rows = (data || []) as BotRow[];
    activeBotsCache = { data: rows, expiresAt: nowMs() + CACHE_TTL.activeBotsMs };
    return rows;
  })().finally(() => {
    activeBotsInFlight = null;
  });

  return activeBotsInFlight;
}

async function setWebhook(token: string, webhookUrl: string): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(webhookUrl)}`);
    const data = await response.json();

    if (data.ok === true) {
      return { success: true };
    } else {
      logger.error(`[Webhook Sync] Telegram error:`, data);
      return {
        success: false,
        error: data.description || 'Unknown Telegram API error'
      };
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error'
    };
  }
}

export async function GET(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request);

    const cachedStatus = getStatusCache;
    const ts = nowMs();
    if (cachedStatus && cachedStatus.expiresAt > ts) {
      return NextResponse.json(cachedStatus.data);
    }

    const bots = await getActiveBots(supabase);

    const results = await Promise.all(
      bots.map(async (bot) => {
        const webhookInfo = await getWebhookInfo(bot.telegram_token);

        return {
          id: bot.id,
          name: bot.name,
          username: bot.username,
          dbWebhookUrl: bot.webhook_url || null,
          telegramWebhookUrl: webhookInfo?.url || null,
          isSynced: bot.webhook_url ? webhookInfo?.url === bot.webhook_url : null,
          needsSync: bot.webhook_url ? webhookInfo?.url !== bot.webhook_url : null,
          pendingUpdates: webhookInfo?.pendingUpdates || 0
        };
      })
    );

    const syncStats = {
      total: results.length,
      synced: results.filter(r => r.isSynced).length,
      needsSync: results.filter(r => r.needsSync).length,
      noWebhook: results.filter(r => !r.dbWebhookUrl).length
    };

    const payload = {
      success: true,
      stats: syncStats,
      bots: results
    };

    getStatusCache = {
      data: payload,
      expiresAt: nowMs() + CACHE_TTL.getStatusMs
    };

    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Failed to fetch bots') {
      return NextResponse.json({ success: false, error: 'Failed to fetch bots' }, { status: 500 });
    }
    logger.error('Error checking webhook status:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabaseSrv: supabase } = await assertSuperAdmin(request);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;

    if (!appUrl) {
      return NextResponse.json({ success: false, error: 'NEXT_PUBLIC_APP_URL not configured' }, { status: 500 });
    }

    const bots = await getActiveBots(supabase);

    const botsWithWebhookInfo = await Promise.all(
      bots.map(async (bot) => ({
        ...bot,
        webhookInfo: await getWebhookInfo(bot.telegram_token),
        expectedWebhookUrl: `${appUrl}/api/telegram/webhook?token=${encodeURIComponent(bot.telegram_token)}`
      }))
    );

    const botsNeedingSync = botsWithWebhookInfo.filter(
      (bot) => !bot.webhookInfo || bot.webhookInfo.url !== bot.expectedWebhookUrl
    );

    const webhookSetResults = await Promise.all(
      botsNeedingSync.map(async (bot) => ({
        bot,
        result: await setWebhook(bot.telegram_token, bot.expectedWebhookUrl)
      }))
    );

    const results: WebhookSyncResult[] = [];
    const webhookSetByBotId = new Map(webhookSetResults.map((item) => [item.bot.id, item.result]));

    for (const item of botsWithWebhookInfo) {
      if (item.webhookInfo?.url === item.expectedWebhookUrl) {
        results.push({
          botId: item.id,
          botName: item.name,
          status: 'already_set',
          webhookUrl: item.expectedWebhookUrl
        });
        continue;
      }

      const result = webhookSetByBotId.get(item.id);
      if (!result) {
        continue;
      }

      logger.dev(result);

      if (result.success) {
        await supabase
          .from('bots')
          .update({
            webhook_url: item.expectedWebhookUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', item.id);

        results.push({
          botId: item.id,
          botName: item.name,
          status: 'synced',
          webhookUrl: item.expectedWebhookUrl
        });

        logger.dev(` [Webhook Sync] Registered webhook for bot: ${item.name}`);
      } else {
        const isUnauthorized = result.error?.toLowerCase().includes('unauthorized');

        if (isUnauthorized) {
          await supabase
            .from('bots')
            .update({
              status: 'error',
              updated_at: new Date().toISOString()
            })
            .eq('id', item.id);

          logger.warn(`[Webhook Sync] Bot "${item.name}" has invalid token - marked as 'error'`);
        }

        results.push({
          botId: item.id,
          botName: item.name,
          status: 'failed',
          error: isUnauthorized ? 'Invalid token (Unauthorized) - Bot marked as error. User needs to update token via @BotFather' : result.error || 'Failed to set webhook with Telegram API'
        });

        logger.error(`[Webhook Sync] Failed to register webhook for bot: ${item.name}`, result.error);
      }
    }

    const syncStats = {
      total: results.length,
      synced: results.filter(r => r.status === 'synced').length,
      alreadySet: results.filter(r => r.status === 'already_set').length,
      failed: results.filter(r => r.status === 'failed').length
    };

    invalidateCaches();

    return NextResponse.json({
      success: true,
      message: `Synced ${syncStats.synced} webhooks, ${syncStats.alreadySet} already set, ${syncStats.failed} failed`,
      stats: syncStats,
      results
    });
  } catch (error) {
    if (error instanceof SuperAdminUnauthorizedError) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Failed to fetch bots') {
      return NextResponse.json({ success: false, error: 'Failed to fetch bots' }, { status: 500 });
    }
    logger.error('Error syncing webhooks:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
