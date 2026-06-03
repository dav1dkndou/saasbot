import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { serverCache, CacheKeys, CacheInvalidation, CACHE_TTL } from '@/lib/cache';
import type { WebhookInfo, WebhookStatusResult, WebhookSyncResponse, WebhookStatusBot, WebhookSyncResult } from './types';

const BOT_STATUS_ACTIVE = 'active';
const BOT_STATUS_ERROR = 'error';
const WEBHOOK_SYNC_STATUS_SYNCED = 'synced';
const WEBHOOK_SYNC_STATUS_ALREADY_SET = 'already_set';
const WEBHOOK_SYNC_STATUS_FAILED = 'failed';
const TELEGRAM_UNAUTHORIZED_TEXT = 'unauthorized';
const TELEGRAM_INVALID_TOKEN_ERROR = 'Invalid token (Unauthorized) - Bot marked as error. User needs to update token via @BotFather';
const TELEGRAM_SET_WEBHOOK_ERROR = 'Failed to set webhook with Telegram API';

type TelegramWebhookInfoResponse = {
  ok?: boolean;
  result?: {
    url?: string;
    pending_update_count?: number;
  };
};

type TelegramSetWebhookResponse = {
  ok?: boolean;
  description?: string;
};

type ActiveBot = {
  id: string;
  name: string;
  username: string;
  telegram_token: string;
  webhook_url: string | null;
  status: string;
};

type SetWebhookResult = {
  success: boolean;
  error?: string;
};

class AdminWebhooksService {
  private _supabase: ReturnType<typeof createServiceRoleSupabase> | null = null;

  private get supabase() {
    if (!this._supabase) {
      this._supabase = createServiceRoleSupabase();
    }
    return this._supabase;
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private getBotsBaseQuery() {
    return this.supabase.from('bots').select('id, name, username, telegram_token, webhook_url, status');
  }

  private async getActiveBots(): Promise<ActiveBot[]> {
    const { data: bots, error } = await this.getBotsBaseQuery().eq('status', BOT_STATUS_ACTIVE);
    if (error) {
      throw new Error(`Failed to fetch bots: ${error.message}`);
    }
    return (bots || []) as ActiveBot[];
  }

  private getExpectedWebhookUrl(appUrl: string, telegramToken: string): string {
    return `${appUrl}/api/telegram/webhook?token=${encodeURIComponent(telegramToken)}`;
  }

  private isUnauthorizedTelegramError(error?: string): boolean {
    return error?.toLowerCase().includes(TELEGRAM_UNAUTHORIZED_TEXT) === true;
  }

  private async markBotAsError(botId: string): Promise<void> {
    await this.supabase
      .from('bots')
      .update({
        status: BOT_STATUS_ERROR,
        updated_at: this.nowIso()
      })
      .eq('id', botId);
  }

  private async updateBotWebhookUrl(botId: string, webhookUrl: string): Promise<void> {
    await this.supabase
      .from('bots')
      .update({
        webhook_url: webhookUrl,
        updated_at: this.nowIso()
      })
      .eq('id', botId);
  }

  private buildStatusBot(bot: ActiveBot, webhookInfo: WebhookInfo | null): WebhookStatusBot {
    const dbWebhookUrl = bot.webhook_url || null;
    const telegramWebhookUrl = webhookInfo?.url || null;
    const isSynced = !!dbWebhookUrl && telegramWebhookUrl === dbWebhookUrl;
    const needsSync = !!dbWebhookUrl && telegramWebhookUrl !== dbWebhookUrl;

    return {
      id: bot.id,
      name: bot.name,
      username: bot.username,
      dbWebhookUrl,
      telegramWebhookUrl,
      isSynced,
      needsSync,
      pendingUpdates: webhookInfo?.pendingUpdates || 0
    };
  }

  private buildStatusStats(results: WebhookStatusBot[]) {
    return {
      total: results.length,
      synced: results.filter(result => result.isSynced).length,
      needsSync: results.filter(result => result.needsSync).length,
      noWebhook: results.filter(result => !result.dbWebhookUrl).length
    };
  }

  private buildSyncStats(results: WebhookSyncResult[]) {
    return {
      total: results.length,
      synced: results.filter(result => result.status === WEBHOOK_SYNC_STATUS_SYNCED).length,
      alreadySet: results.filter(result => result.status === WEBHOOK_SYNC_STATUS_ALREADY_SET).length,
      failed: results.filter(result => result.status === WEBHOOK_SYNC_STATUS_FAILED).length
    };
  }

  private async getWebhookInfo(token: string): Promise<WebhookInfo | null> {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
      const data = (await response.json()) as TelegramWebhookInfoResponse;

      if (data.ok) {
        return {
          url: data.result?.url || '',
          pendingUpdates: data.result?.pending_update_count || 0
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private async setWebhook(token: string, webhookUrl: string): Promise<SetWebhookResult> {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(webhookUrl)}`);
      const data = (await response.json()) as TelegramSetWebhookResponse;

      if (data.ok === true) {
        return { success: true };
      }

      console.error(`[WebhookSync] Telegram error:`, data);
      return {
        success: false,
        error: data.description || 'Unknown Telegram API error'
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Network error'
      };
    }
  }

  async checkWebhookStatus(): Promise<WebhookStatusResult> {
    const cacheKey = CacheKeys.adminWebhooksStatus();

    const cached = await serverCache.get<WebhookStatusResult>(cacheKey);
    if (cached) {
      logger.dev(`[AdminWebhooks] Status cache HIT: ${cacheKey}`);
      return cached;
    }

    const bots = await this.getActiveBots();

    const results: WebhookStatusBot[] = [];

    for (const bot of bots) {
      const webhookInfo = await this.getWebhookInfo(bot.telegram_token);
      results.push(this.buildStatusBot(bot, webhookInfo));
    }

    const stats = this.buildStatusStats(results);

    const result: WebhookStatusResult = {
      success: true,
      stats,
      bots: results
    };

    await serverCache.set(cacheKey, result, { ttl: CACHE_TTL.WEBHOOK_STATUS });
    logger.dev(`[AdminWebhooks] Status cached: ${cacheKey}`);

    return result;
  }

  async syncWebhooks(appUrl: string): Promise<WebhookSyncResponse> {
    const bots = await this.getActiveBots();

    const results: WebhookSyncResult[] = [];

    for (const bot of bots) {
      const expectedWebhookUrl = this.getExpectedWebhookUrl(appUrl, bot.telegram_token);
      const webhookInfo = await this.getWebhookInfo(bot.telegram_token);

      if (webhookInfo?.url === expectedWebhookUrl) {
        results.push({
          botId: bot.id,
          botName: bot.name,
          status: WEBHOOK_SYNC_STATUS_ALREADY_SET,
          webhookUrl: expectedWebhookUrl
        });
        continue;
      }

      const result = await this.setWebhook(bot.telegram_token, expectedWebhookUrl);

      if (result.success) {
        await this.updateBotWebhookUrl(bot.id, expectedWebhookUrl);

        results.push({
          botId: bot.id,
          botName: bot.name,
          status: WEBHOOK_SYNC_STATUS_SYNCED,
          webhookUrl: expectedWebhookUrl
        });

        logger.dev(`[WebhookSync] Registered webhook for bot: ${bot.name}`);
      } else {
        const isUnauthorized = this.isUnauthorizedTelegramError(result.error);

        if (isUnauthorized) {
          await this.markBotAsError(bot.id);

          console.warn(`[WebhookSync] Bot "${bot.name}" has invalid token - marked as 'error'`);
        }

        results.push({
          botId: bot.id,
          botName: bot.name,
          status: WEBHOOK_SYNC_STATUS_FAILED,
          error: isUnauthorized ? TELEGRAM_INVALID_TOKEN_ERROR : result.error || TELEGRAM_SET_WEBHOOK_ERROR
        });

        console.error(` [WebhookSync] Failed to register webhook for bot: ${bot.name}`, result.error);
      }
    }

    const stats = this.buildSyncStats(results);

    logger.dev(`[WebhookSync] Completed:`, stats);

    await CacheInvalidation.invalidateWebhooks();

    return {
      success: true,
      message: `Synced ${stats.synced} webhooks, ${stats.alreadySet} already set, ${stats.failed} failed`,
      stats,
      results
    };
  }
}

export const adminWebhooksService = new AdminWebhooksService();
